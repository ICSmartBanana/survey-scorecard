import { validate as validateFormula, evaluate, isTruthy } from "./formula";
import { validateLanguages } from "./i18n";
import { QUESTION_TYPES, allQuestions, type Question, type TemplateDefinition } from "./types";

const KEY = /^[a-z][a-z0-9_]*$/;
const RESERVED = new Set(["prev", "period", "value", "vendor", "true", "false", "null"]);

/** Returns a list of human-readable problems; empty means the template is valid. */
export function validateTemplate(def: TemplateDefinition): string[] {
  const errs: string[] = [];
  if (!def || !Array.isArray(def.sections)) return ["Template must have sections."];
  const qs = allQuestions(def);
  const keys = new Set<string>();
  for (const q of qs) {
    if (!KEY.test(q.key)) errs.push(`Question key "${q.key}" must be lowercase letters, digits and underscores.`);
    if (RESERVED.has(q.key)) errs.push(`"${q.key}" is a reserved word.`);
    if (keys.has(q.key)) errs.push(`Duplicate question key "${q.key}".`);
    keys.add(q.key);
    if (!QUESTION_TYPES.includes(q.type)) errs.push(`"${q.key}": unknown type "${q.type}".`);
    if (!q.label?.trim()) errs.push(`"${q.key}": label is required.`);
    if (["select", "radio", "checkbox", "ranking", "matrix"].includes(q.type) && !q.options?.length) errs.push(`"${q.key}": add at least one option.`);
    if (q.type === "matrix" && !q.rows?.length) errs.push(`"${q.key}": add at least one row.`);
    if (q.type === "computed" && !q.expression) errs.push(`"${q.key}": computed questions need a formula.`);
  }
  for (const m of def.metrics ?? []) {
    if (!KEY.test(m.key)) errs.push(`Metric key "${m.key}" is invalid.`);
    if (keys.has(m.key)) errs.push(`Metric "${m.key}" clashes with a question key.`);
    keys.add(m.key);
  }
  for (const q of qs) {
    if (q.showIf) { const e = validateFormula(q.showIf, keys); if (e) errs.push(`"${q.key}" show-if: ${e}`); }
    if (q.expression) { const e = validateFormula(q.expression, keys); if (e) errs.push(`"${q.key}" formula: ${e}`); }
    if (q.extraction) {
      const fkeys = new Set<string>();
      for (const f of q.extraction.fields) {
        if (!KEY.test(f.key)) errs.push(`"${q.key}" extraction field "${f.key}" is invalid.`);
        if (fkeys.has(f.key)) errs.push(`"${q.key}" has duplicate extraction field "${f.key}".`);
        fkeys.add(f.key);
        if (f.prefill && !qs.some((x) => x.key === f.prefill)) errs.push(`"${q.key}.${f.key}" prefills unknown question "${f.prefill}".`);
      }
      const v = q.extraction.verification;
      if (v?.periodField && !fkeys.has(v.periodField)) errs.push(`"${q.key}": period check field "${v.periodField}" is not an extraction field.`);
      if (v?.entityField && !fkeys.has(v.entityField)) errs.push(`"${q.key}": entity check field "${v.entityField}" is not an extraction field.`);
      for (const r of v?.rules ?? []) { const e = validateFormula(r.expression, fkeys); if (e) errs.push(`"${q.key}" rule: ${e}`); }
    }
  }
  for (const m of def.metrics ?? []) { const e = validateFormula(m.expression, keys); if (e) errs.push(`Metric "${m.key}": ${e}`); }
  errs.push(...validateLanguages(def));
  return errs;
}

export function isVisible(q: Question, answers: Record<string, unknown>): boolean {
  if (!q.showIf) return true;
  try { return isTruthy(evaluate(q.showIf, answers as Record<string, unknown>)); } catch { return true; }
}

const empty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** Validate vendor answers before submission. Returns {questionKey: message}. Org-answered questions are skipped. */
export function validateAnswers(def: TemplateDefinition, answers: Record<string, unknown>, attachmentCounts: Record<string, number>): Record<string, string> {
  const errs: Record<string, string> = {};
  for (const q of allQuestions(def)) {
    if (q.type === "computed" || q.answeredBy === "org" || !isVisible(q, answers)) continue;
    const v = q.type === "file" ? (attachmentCounts[q.key] ? 1 : null) : answers[q.key];
    if (empty(v)) { if (q.required) errs[q.key] = "Required"; continue; }
    if (q.type === "matrix") {
      const m = (v ?? {}) as Record<string, string>;
      const missing = (q.rows ?? []).filter((r) => !m[r.value]);
      if (q.required && missing.length) errs[q.key] = `Answer every row (${missing.length} left)`;
      continue;
    }
    if (q.type === "ranking") {
      if (!Array.isArray(v) || (q.required && v.length !== (q.options?.length ?? 0))) errs[q.key] = "Rank every item";
      continue;
    }
    if (q.type === "time" && !/^\d{2}:\d{2}$/.test(String(v))) errs[q.key] = "Invalid time";
    if (q.type === "nps") { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 10) errs[q.key] = "Pick 0–10"; }
    if (q.type === "number" || q.type === "rating" || q.type === "slider") {
      const n = Number(v);
      if (!Number.isFinite(n)) errs[q.key] = "Must be a number";
      else if (q.min !== undefined && n < q.min) errs[q.key] = `Must be at least ${q.min}`;
      else if (q.max !== undefined && n > q.max) errs[q.key] = `Must be at most ${q.max}`;
    }
    if (q.type === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v))) errs[q.key] = "Invalid email";
    if (q.type === "url" && !/^https?:\/\/\S+$/.test(String(v))) errs[q.key] = "Invalid URL";
    if (q.type === "date" && Number.isNaN(Date.parse(String(v)))) errs[q.key] = "Invalid date";
    if (q.type === "daterange") {
      const r = v as { start?: string; end?: string };
      if (!r?.start || !r?.end) { if (q.required) errs[q.key] = "Both dates required"; }
      else if (r.start > r.end) errs[q.key] = "Start must be before end";
    }
    if ((q.type === "select" || q.type === "radio") && !q.options?.some((o) => o.value === v) && !(q.allowOther && v === "__other")) errs[q.key] = "Invalid choice";
    if (q.allowOther && (v === "__other" || (Array.isArray(v) && v.includes("__other"))) && !String(answers[`${q.key}__other`] ?? "").trim()) errs[q.key] = "Please specify “Other”";
  }
  return errs;
}
