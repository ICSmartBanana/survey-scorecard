/**
 * Extraction agent: reads a NormalizedDoc and returns the fields named in the template's
 * extraction schema, each with confidence and a verbatim evidence quote, plus a summary.
 * Uses Claude structured outputs; falls back to a heuristic extractor when no API key is set.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { ExtractionSchema, ExtractionField } from "../types";
import type { NormalizedDoc } from "./readers";

export interface ExtractedField { value: string | number | boolean | null; confidence: number; evidence: string | null }
export interface ExtractionResult {
  documentType: string;
  matchesExpectedType: boolean;
  summary: string;
  fields: Record<string, ExtractedField>;
  issues: string[];
  model: string;
}

const MODEL = "claude-opus-5-5";

function valueSchema(f: ExtractionField) {
  const t = f.type === "number" ? "number" : f.type === "boolean" ? "boolean" : "string";
  return {
    type: "object",
    additionalProperties: false,
    required: ["value", "confidence", "evidence"],
    properties: {
      value: { anyOf: [{ type: t }, { type: "null" }], description: f.description ?? f.label },
      confidence: { type: "number", description: "0-1: how sure you are this value is correct and present in the document" },
      evidence: { anyOf: [{ type: "string" }, { type: "null" }], description: "Short verbatim quote from the document supporting the value" },
    },
  };
}

export function buildOutputSchema(schema: ExtractionSchema) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["document_type", "matches_expected_type", "summary", "fields", "issues"],
    properties: {
      document_type: { type: "string" },
      matches_expected_type: { type: "boolean" },
      summary: { type: "string" },
      fields: {
        type: "object",
        additionalProperties: false,
        required: schema.fields.map((f) => f.key),
        properties: Object.fromEntries(schema.fields.map((f) => [f.key, valueSchema(f)])),
      },
      issues: { type: "array", items: { type: "string" } },
    },
  };
}

function prompt(schema: ExtractionSchema, doc: NormalizedDoc, vendorName: string, period: { start: Date; end: Date }) {
  const fieldLines = schema.fields
    .map((f) => `- ${f.key} (${f.type}${f.required ? ", required" : ""}): ${f.label}${f.description ? ` - ${f.description}` : ""}`)
    .join("\n");
  return `You are a document data-extraction agent in a vendor-assessment platform. A vendor ("${vendorName}") uploaded this document as evidence for the reporting period ${period.start.toISOString().slice(0, 10)} to ${period.end.toISOString().slice(0, 10)}.

Expected document type: ${schema.documentType ?? "not specified"}
${schema.instructions ? `Instructions from the requester: ${schema.instructions}\n` : ""}
Extract these fields:
${fieldLines}

Rules:
- Only report values actually present in the document. If a value is absent or illegible, return null with low confidence. Never guess or compute values that are not stated, unless the field description asks for a calculation.
- Numbers: plain numbers in the unit named by the field (no thousands separators or units). Dates: ISO format YYYY-MM-DD.
- evidence: a short verbatim quote (or, for images/video, a description of where the value appears).
- summary: 2-4 sentences describing what the document is, who issued it, to whom, the period it covers and the key figures.
- issues: anything a reviewer should know: document looks edited or inconsistent, totals don't add up, wrong period, different company name, partial pages, poor scan quality, not the expected document type.
${doc.notes.length ? `\nReader notes: ${doc.notes.join(" ")}` : ""}
${doc.text ? `\nExtracted text of the document:\n<document_text>\n${doc.text}\n</document_text>` : ""}`;
}

export async function extractWithClaude(doc: NormalizedDoc, schema: ExtractionSchema, vendorName: string, period: { start: Date; end: Date }): Promise<ExtractionResult> {
  const client = new Anthropic();
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...(doc.visuals as Anthropic.Beta.BetaContentBlockParam[]),
    { type: "text", text: prompt(schema, doc, vendorName, period) },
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
    fields: Record<string, ExtractedField>; issues: string[];
  };
  return {
    documentType: parsed.document_type, matchesExpectedType: parsed.matches_expected_type, summary: parsed.summary,
    fields: parsed.fields, issues: parsed.issues, model: response.model,
  };
}

/** Offline fallback: label-proximity regex search. Good enough for demos; low confidence by design. */
export function extractHeuristic(doc: NormalizedDoc, schema: ExtractionSchema): ExtractionResult {
  const text = doc.text;
  const lines = text.split(/\r?\n/);
  const fields: Record<string, ExtractedField> = {};
  const GENERIC = new Set(["name", "total", "date", "number", "the", "and", "for", "end", "per", "not", "stated", "units", "value", "amount", "or", "e.g"]);
  const words = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  for (const f of schema.fields) {
    // Distinctive words weigh more than generic ones ("substation" beats "name").
    const keys = [...new Set([...words(f.label), ...words(f.key.replace(/_/g, " "))])];
    const weight = (k: string) => (GENERIC.has(k) ? 0.3 : 1);
    const maxScore = keys.reduce((s, k) => s + weight(k), 0);
    const threshold = Math.min(1, maxScore);
    let best: { line: string; score: number } | null = null;
    for (const line of lines) {
      const labelPart = (line.includes(":") ? line.slice(0, line.indexOf(":")) : line).toLowerCase();
      const score = keys.filter((k) => labelPart.includes(k)).reduce((s, k) => s + weight(k), 0);
      if (score > 0 && score >= threshold && (!best || score > best.score)) best = { line, score };
    }
    let value: ExtractedField["value"] = null;
    if (best) {
      const after = best.line.includes(":") ? best.line.slice(best.line.indexOf(":") + 1).trim() : best.line;
      if (f.type === "number") {
        const m = after.match(/-?\d[\d,]*(?:\.\d+)?/);
        value = m ? Number(m[0].replace(/,/g, "")) : null;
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
    fields[f.key] = { value, confidence: conf, evidence: best?.line.trim().slice(0, 200) ?? null };
  }
  const issues = doc.visuals.length && !text ? ["Demo mode: no ANTHROPIC_API_KEY set, so images/scans could not be read. Configure a key to enable vision OCR."] : ["Demo mode: heuristic extraction (set ANTHROPIC_API_KEY for AI extraction)."];
  return {
    documentType: schema.documentType ?? "Unknown", matchesExpectedType: true,
    summary: text ? text.replace(/\s+/g, " ").trim().slice(0, 280) + (text.length > 280 ? "…" : "") : "No readable text.",
    fields, issues, model: "heuristic",
  };
}

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

export async function extract(doc: NormalizedDoc, schema: ExtractionSchema, vendorName: string, period: { start: Date; end: Date }) {
  if (!aiEnabled()) return extractHeuristic(doc, schema);
  try {
    return await extractWithClaude(doc, schema, vendorName, period);
  } catch (e) {
    // Never lose an upload because the model call failed; fall back and tell the reviewer why.
    const r = extractHeuristic(doc, schema);
    const msg = e instanceof Anthropic.APIError ? `${e.status ?? ""} ${e.message}` : (e as Error).message;
    r.issues = [`AI extraction failed (${msg.slice(0, 160)}); used basic text matching instead.`, ...r.issues.filter((i) => !i.startsWith("Demo mode"))];
    return r;
  }
}
