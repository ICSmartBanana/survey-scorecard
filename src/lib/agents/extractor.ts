/**
 * Extraction agent: reads a NormalizedDoc and returns
 *  - the fields named in the template's extraction schema (value, unit, confidence, verbatim evidence),
 *  - "discovered" facts the schema didn't ask for, each with a suggested data-dictionary field,
 *  - a summary and reviewer issues.
 * Labels are matched by meaning (synonyms from the org's data dictionary), and numbers are converted
 * to the field's unit. Uses Claude structured outputs; falls back to a heuristic extractor without an API key.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { ExtractionSchema, ExtractionField } from "../types";
import type { NormalizedDoc } from "./readers";
import { convert, normalizeUnit, normLabel, parseQuantity } from "../units";

export interface ExtractedField { value: string | number | boolean | null; confidence: number; evidence: string | null; unit?: string | null; converted?: string }
export interface Discovered { label: string; value: string; unit: string | null; evidence: string | null; suggestedField: string | null }
export interface ExtractionResult {
  documentType: string;
  matchesExpectedType: boolean;
  summary: string;
  fields: Record<string, ExtractedField>;
  discovered: Discovered[];
  issues: string[];
  model: string;
}
export interface DictionaryEntry { key: string; label: string; unit?: string | null; synonyms: string[] }

const MODEL = "claude-opus-5-5";
const nullable = (t: string) => ({ anyOf: [{ type: t }, { type: "null" }] });

function valueSchema(f: ExtractionField) {
  const t = f.type === "number" ? "number" : f.type === "boolean" ? "boolean" : "string";
  return {
    type: "object", additionalProperties: false,
    required: ["value", "unit", "confidence", "evidence"],
    properties: {
      value: { ...nullable(t), description: f.description ?? f.label },
      unit: { ...nullable("string"), description: "Unit exactly as printed next to the value (e.g. kWh, MWh, litres), or null" },
      confidence: { type: "number", description: "0-1: how sure you are this value is correct and present in the document" },
      evidence: { ...nullable("string"), description: "Short verbatim quote from the document supporting the value" },
    },
  };
}

export function buildOutputSchema(schema: ExtractionSchema) {
  return {
    type: "object", additionalProperties: false,
    required: ["document_type", "matches_expected_type", "summary", "fields", "discovered", "issues"],
    properties: {
      document_type: { type: "string" },
      matches_expected_type: { type: "boolean" },
      summary: { type: "string" },
      fields: { type: "object", additionalProperties: false, required: schema.fields.map((f) => f.key), properties: Object.fromEntries(schema.fields.map((f) => [f.key, valueSchema(f)])) },
      discovered: {
        type: "array",
        items: {
          type: "object", additionalProperties: false, required: ["label", "value", "unit", "evidence", "suggested_field"],
          properties: { label: { type: "string" }, value: { type: "string" }, unit: nullable("string"), evidence: nullable("string"), suggested_field: { ...nullable("string"), description: "Key of the matching data-dictionary field, or null" } },
        },
      },
      issues: { type: "array", items: { type: "string" } },
    },
  };
}

function prompt(schema: ExtractionSchema, doc: NormalizedDoc, vendorName: string, period: { start: Date; end: Date }, dictionary: DictionaryEntry[]) {
  const fieldLines = schema.fields.map((f) =>
    `- ${f.key} (${f.type}${f.required ? ", required" : ""}${f.unit ? `, report in ${f.unit}` : ""}): ${f.label}${f.description ? ` - ${f.description}` : ""}${f.synonyms?.length ? ` [also called: ${f.synonyms.join(", ")}]` : ""}`).join("\n");
  const dict = dictionary.slice(0, 120).map((d) => `- ${d.key}: ${d.label}${d.unit ? ` (${d.unit})` : ""}${d.synonyms.length ? ` [${d.synonyms.slice(0, 8).join(", ")}]` : ""}`).join("\n");
  return `You are a document data-extraction agent in a vendor-assessment platform. "${vendorName}" uploaded this document as evidence for the reporting period ${period.start.toISOString().slice(0, 10)} to ${period.end.toISOString().slice(0, 10)}.

Expected document type: ${schema.documentType ?? "not specified"}
${schema.instructions ? `Instructions from the requester: ${schema.instructions}\n` : ""}
Extract these fields:
${fieldLines}

Rules:
- Documents rarely use our exact field names. Match by meaning: "Units consumed", "Energy charges units" and "kWh billed" are all electricity consumption. Use the synonyms given.
- Only report values actually present in the document. If absent or illegible, return null with low confidence. Never guess or compute values that are not stated, unless the field description asks for a calculation.
- Numbers: plain numbers without thousands separators. Put the unit exactly as printed in "unit" (we convert units ourselves). Dates: YYYY-MM-DD.
- evidence: a short verbatim quote (or, for images/video, where the value appears).
- discovered: list up to 25 other useful facts on the document that the fields above don't cover (e.g. meter number, tariff, contract demand, maximum demand, certificate scope). For each, set suggested_field to the key of the best matching entry in the data dictionary below, or null if none fits.
- summary: 2-4 sentences: what the document is, who issued it, to whom, the period it covers and the key figures.
- issues: anything a reviewer should know: looks edited or inconsistent, totals don't add up, wrong period, different company name, partial pages, poor scan quality, not the expected document type.

Data dictionary (our canonical fields):
${dict || "(empty)"}
${doc.notes.length ? `\nReader notes: ${doc.notes.join(" ")}` : ""}
${doc.text ? `\nExtracted text of the document:\n<document_text>\n${doc.text}\n</document_text>` : ""}`;
}

/** Convert numeric fields to the unit the schema asks for. */
function normalizeUnits(schema: ExtractionSchema, fields: Record<string, ExtractedField>, issues: string[]) {
  for (const f of schema.fields) {
    const got = fields[f.key];
    if (!got || f.type !== "number" || typeof got.value !== "number" || !f.unit || !got.unit) continue;
    if (normalizeUnit(got.unit) === normalizeUnit(f.unit)) continue;
    const c = convert(got.value, got.unit, f.unit);
    if (c === null) { issues.push(`"${f.label}" is in ${got.unit}, which can't be converted to ${f.unit}.`); got.confidence = Math.min(got.confidence, 0.4); continue; }
    got.converted = `${got.value} ${got.unit} → ${c} ${f.unit}`;
    got.value = c;
    got.unit = f.unit;
  }
}

export async function extractWithClaude(doc: NormalizedDoc, schema: ExtractionSchema, vendorName: string, period: { start: Date; end: Date }, dictionary: DictionaryEntry[] = []): Promise<ExtractionResult> {
  const client = new Anthropic();
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...(doc.visuals as Anthropic.Beta.BetaContentBlockParam[]),
    { type: "text", text: prompt(schema, doc, vendorName, period, dictionary) },
  ];
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: buildOutputSchema(schema) } },
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined to process this document.");
  if (response.stop_reason === "max_tokens") throw new Error("Extraction output was truncated.");
  const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  const parsed = JSON.parse(text) as {
    document_type: string; matches_expected_type: boolean; summary: string;
    fields: Record<string, ExtractedField>; discovered: { label: string; value: string; unit: string | null; evidence: string | null; suggested_field: string | null }[]; issues: string[];
  };
  const keys = new Set(dictionary.map((d) => d.key));
  const result: ExtractionResult = {
    documentType: parsed.document_type, matchesExpectedType: parsed.matches_expected_type, summary: parsed.summary,
    fields: parsed.fields, issues: parsed.issues, model: response.model,
    discovered: (parsed.discovered ?? []).map((d) => ({ label: d.label, value: d.value, unit: d.unit, evidence: d.evidence, suggestedField: d.suggested_field && keys.has(d.suggested_field) ? d.suggested_field : null })),
  };
  normalizeUnits(schema, result.fields, result.issues);
  return result;
}

const GENERIC = new Set(["name", "total", "date", "number", "the", "and", "for", "end", "per", "not", "stated", "units", "value", "amount", "or", "e.g"]);
const words = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** Find the dictionary field a free-text label most likely refers to (exact synonym > contains). */
export function matchDictionary(label: string, dictionary: DictionaryEntry[]): string | null {
  const l = normLabel(label);
  if (!l) return null;
  for (const d of dictionary) if ([d.label, d.key.replace(/_/g, " "), ...d.synonyms].some((s) => normLabel(s) === l)) return d.key;
  for (const d of dictionary) if ([d.label, ...d.synonyms].some((s) => { const n = normLabel(s); return n.length > 3 && (l.includes(n) || n.includes(l)); })) return d.key;
  return null;
}

/** Offline fallback: label-proximity matching (with synonyms) + unit parsing. Low confidence by design. */
export function extractHeuristic(doc: NormalizedDoc, schema: ExtractionSchema, dictionary: DictionaryEntry[] = []): ExtractionResult {
  const text = doc.text;
  const lines = text.split(/\r?\n/);
  const fields: Record<string, ExtractedField> = {};
  const used = new Set<string>();
  for (const f of schema.fields) {
    const phrases = [f.label, ...(f.synonyms ?? [])];
    const keys = [...new Set([...words(f.label), ...words(f.key.replace(/_/g, " "))])];
    const weight = (k: string) => (GENERIC.has(k) ? 0.3 : 1);
    const maxScore = keys.reduce((s, k) => s + weight(k), 0);
    const threshold = Math.min(1, maxScore);
    let best: { line: string; score: number } | null = null;
    for (const line of lines) {
      const labelPart = (line.includes(":") ? line.slice(0, line.indexOf(":")) : line).toLowerCase();
      // An exact synonym/label phrase wins outright.
      const phraseHit = phrases.some((p) => normLabel(p) && normLabel(labelPart) === normLabel(p));
      const score = phraseHit ? 100 : keys.filter((k) => labelPart.includes(k)).reduce((s, k) => s + weight(k), 0);
      if (score > 0 && score >= threshold && (!best || score > best.score)) best = { line, score };
    }
    let value: ExtractedField["value"] = null;
    let unit: string | null = null;
    if (best) {
      used.add(best.line);
      const after = best.line.includes(":") ? best.line.slice(best.line.indexOf(":") + 1).trim() : best.line;
      if (f.type === "number") {
        const q = parseQuantity(after) ?? parseQuantity(best.line);
        value = q?.value ?? null;
        const labelUnit = best.line.match(/\(([^)]+)\)/)?.[1];
        unit = q?.unit ?? normalizeUnit(labelUnit) ?? null;
      } else if (f.type === "date") {
        const m = after.match(/\d{4}-\d{2}-\d{2}/) ?? after.match(/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/);
        value = m ? m[0] : null;
      } else if (f.type === "boolean") {
        value = /\b(yes|true|valid|certified)\b/i.test(after);
      } else {
        value = after || null;
      }
    }
    const conf = value === null ? 0 : best && best.score >= 2 ? 0.8 : 0.6;
    fields[f.key] = { value, unit, confidence: conf, evidence: best?.line.trim().slice(0, 200) ?? null };
  }
  const discovered: Discovered[] = lines
    .filter((l) => l.includes(":") && !used.has(l))
    .map((l) => { const i = l.indexOf(":"); return { label: l.slice(0, i).trim(), raw: l.slice(i + 1).trim(), line: l.trim() }; })
    .filter((d) => d.label && d.raw && d.label.length < 60)
    .slice(0, 25)
    .map((d) => { const q = parseQuantity(d.raw); const unitInLabel = normalizeUnit(d.label.match(/\(([^)]+)\)/)?.[1]); return { label: d.label, value: d.raw, unit: q?.unit ?? unitInLabel ?? null, evidence: d.line, suggestedField: matchDictionary(d.label, dictionary) }; });
  const issues = doc.visuals.length && !text ? ["Demo mode: no ANTHROPIC_API_KEY set, so images/scans could not be read. Configure a key to enable vision OCR."] : ["Demo mode: heuristic extraction (set ANTHROPIC_API_KEY for AI extraction)."];
  const result: ExtractionResult = {
    documentType: schema.documentType ?? "Unknown", matchesExpectedType: true,
    summary: text ? text.replace(/\s+/g, " ").trim().slice(0, 280) + (text.length > 280 ? "…" : "") : "No readable text.",
    fields, discovered, issues, model: "heuristic",
  };
  normalizeUnits(schema, result.fields, result.issues);
  return result;
}

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

export async function extract(doc: NormalizedDoc, schema: ExtractionSchema, vendorName: string, period: { start: Date; end: Date }, dictionary: DictionaryEntry[] = []) {
  if (!aiEnabled()) return extractHeuristic(doc, schema, dictionary);
  try {
    return await extractWithClaude(doc, schema, vendorName, period, dictionary);
  } catch (e) {
    // Never lose an upload because the model call failed; fall back and tell the reviewer why.
    const r = extractHeuristic(doc, schema, dictionary);
    const msg = e instanceof Anthropic.APIError ? `${e.status ?? ""} ${e.message}` : (e as Error).message;
    r.issues = [`AI extraction failed (${msg.slice(0, 160)}); used basic text matching instead.`, ...r.issues.filter((i) => !i.startsWith("Demo mode"))];
    return r;
  }
}
