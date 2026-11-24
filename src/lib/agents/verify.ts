/**
 * Verification agent (deterministic). Cheap automated checks that decide what a human must
 * look at. It does not claim a document is authentic: it surfaces risk so reviewers spend
 * time only where it matters.
 */
import { evaluate, isTruthy } from "../formula";
import type { ExtractionSchema } from "../types";
import type { ExtractionResult } from "./extractor";
import { nearDuplicateMessage, type NearDuplicate } from "./fingerprint";

export type CheckLevel = "pass" | "warn" | "fail";
export interface Check { code: string; level: CheckLevel; message: string }

const STOP = new Set(["pvt", "private", "ltd", "limited", "inc", "llc", "llp", "co", "corp", "corporation", "company", "the", "and", "gmbh", "plc", "sa", "ag", "bv"]);
const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t && !STOP.has(t));

export function nameSimilarity(a: string, b: string): number {
  const ta = new Set(tokens(a)), tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  ta.forEach((t) => tb.has(t) && inter++);
  return inter / Math.min(ta.size, tb.size);
}

export function parseDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // day-first (most of the world)
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(Date.UTC(y, +m[2] - 1, +m[1])); }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}

export interface VerifyInput {
  result: ExtractionResult;
  schema: ExtractionSchema;
  vendorName: string;
  period: { start: Date; end: Date };
  duplicateOf: { submissionId: string; periodKey: string; vendorName: string }[];
  previous: Record<string, unknown>; // previous period's answers, keyed by question key
  forensics?: string[]; // tampering signals from forensics.ts (reviewer hints, never rejections)
  nearDuplicates?: NearDuplicate[]; // text-fingerprint matches from fingerprint.ts
}

/** Checks that are useful to reviewers but must not be shown to vendors (they name other vendors or reveal what we look for). */
export const REVIEWER_ONLY_CHECKS = new Set(["duplicate", "near_duplicate", "forensics"]);

/** Signals that apply to every file, with or without an extraction schema. */
export function integrityChecks(i: { forensics?: string[]; nearDuplicates?: NearDuplicate[] }): Check[] {
  return [
    ...(i.forensics ?? []).map((message) => ({ code: "forensics", level: "warn" as const, message })),
    ...(i.nearDuplicates ?? []).map((d) => ({ code: "near_duplicate", level: "warn" as const, message: nearDuplicateMessage(d) })),
  ];
}

export function verify(i: VerifyInput): { checks: Check[]; needsReview: boolean } {
  const checks: Check[] = [];
  const minConf = i.schema.minConfidence ?? 0.7;
  const v = i.schema.verification ?? {};

  if (!i.result.matchesExpectedType && i.schema.documentType)
    checks.push({ code: "doc_type", level: "fail", message: `Looks like "${i.result.documentType}", expected "${i.schema.documentType}".` });

  for (const f of i.schema.fields) {
    const got = i.result.fields[f.key];
    if (!got || got.value === null) {
      if (f.required) checks.push({ code: "missing", level: "fail", message: `Required field "${f.label}" not found in document.` });
      continue;
    }
    if (got.confidence < minConf)
      checks.push({ code: "low_confidence", level: "warn", message: `"${f.label}" read with low confidence (${Math.round(got.confidence * 100)}%).` });
  }

  if (v.periodField) {
    const d = parseDate(i.result.fields[v.periodField]?.value);
    const grace = 10 * 86400000;
    if (!d) checks.push({ code: "period", level: "warn", message: "Could not read a date to confirm the reporting period." });
    else if (d.getTime() < i.period.start.getTime() - grace || d.getTime() > i.period.end.getTime() + grace)
      checks.push({ code: "period", level: "fail", message: `Document date ${d.toISOString().slice(0, 10)} is outside the reporting period ${i.period.start.toISOString().slice(0, 10)} – ${i.period.end.toISOString().slice(0, 10)}.` });
    else checks.push({ code: "period", level: "pass", message: "Document date falls within the reporting period." });
  }

  if (v.entityField) {
    const name = i.result.fields[v.entityField]?.value;
    if (typeof name === "string" && name) {
      const sim = nameSimilarity(name, i.vendorName);
      checks.push(sim >= 0.5
        ? { code: "entity", level: "pass", message: `Account holder "${name}" matches the vendor.` }
        : { code: "entity", level: "warn", message: `Account holder "${name}" does not obviously match vendor "${i.vendorName}" (subsidiary or site name?).` });
    } else checks.push({ code: "entity", level: "warn", message: "Account holder name not found." });
  }

  for (const r of v.rules ?? []) {
    const ctx = Object.fromEntries(Object.entries(i.result.fields).map(([k, f]) => [k, f.value]));
    try {
      if (!isTruthy(evaluate(r.expression, ctx))) checks.push({ code: "rule", level: "fail", message: r.message });
    } catch (e) {
      checks.push({ code: "rule", level: "warn", message: `Rule "${r.expression}" could not run: ${(e as Error).message}` });
    }
  }

  if (v.maxChangePct !== undefined) {
    for (const f of i.schema.fields) {
      const cur = i.result.fields[f.key]?.value;
      const prev = f.prefill ? i.previous[f.prefill] : undefined;
      if (typeof cur === "number" && typeof prev === "number" && prev !== 0) {
        const pct = ((cur - prev) / Math.abs(prev)) * 100;
        if (Math.abs(pct) > v.maxChangePct)
          checks.push({ code: "anomaly", level: "warn", message: `"${f.label}" changed ${pct > 0 ? "+" : ""}${pct.toFixed(0)}% vs last period (${prev} → ${cur}).` });
      }
    }
  }

  for (const d of i.duplicateOf)
    checks.push({ code: "duplicate", level: "fail", message: `Identical file was already submitted by ${d.vendorName} for ${d.periodKey}.` });
  checks.push(...integrityChecks(i));

  for (const f of i.schema.fields) {
    const c = i.result.fields[f.key]?.converted;
    if (c) checks.push({ code: "unit", level: "pass", message: `"${f.label}" converted ${c}.` });
  }
  for (const issue of i.result.issues) checks.push({ code: "agent_note", level: "warn", message: issue });

  return { checks, needsReview: checks.some((c) => c.level !== "pass") };
}
