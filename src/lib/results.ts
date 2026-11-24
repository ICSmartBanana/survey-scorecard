/** Survey results analytics (pure functions; used by the Results page and exports). */
import { allQuestions, OTHER, respondentLabel, type Question, type TemplateDefinition } from "./types";

export type Summary =
  | { kind: "choice"; total: number; counts: { value: string; label: string; count: number }[]; other: string[] }
  | { kind: "numeric"; n: number; mean: number | null; median: number | null; min: number | null; max: number | null; buckets: { label: string; count: number }[] }
  | { kind: "nps"; n: number; promoters: number; passives: number; detractors: number; score: number | null }
  | { kind: "matrix"; n: number; rows: { value: string; label: string; counts: number[]; avgScore: number | null }[]; columns: string[] }
  | { kind: "ranking"; n: number; items: { value: string; label: string; avgRank: number | null }[] }
  | { kind: "text"; n: number; samples: string[] }
  | { kind: "files"; n: number };

const empty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
const nums = (xs: unknown[]) => xs.map(Number).filter((x) => Number.isFinite(x));

export function summarize(q: Question, responses: Record<string, unknown>[]): Summary {
  const vals = responses.map((r) => r[q.key]).filter((v) => !empty(v));
  switch (q.type) {
    case "radio": case "select": case "checkbox": case "boolean": {
      const opts = q.type === "boolean" ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }] : [...(q.options ?? []), ...(q.allowOther ? [{ value: OTHER, label: "Other" }] : [])];
      const flat = vals.flatMap((v) => (Array.isArray(v) ? v : [v])).map(String);
      return {
        kind: "choice", total: vals.length,
        counts: opts.map((o) => ({ value: o.value, label: o.label, count: flat.filter((x) => x === o.value).length })),
        other: responses
          .filter((r) => { const v = r[q.key]; return v === OTHER || (Array.isArray(v) && v.includes(OTHER)); })
          .map((r) => r[`${q.key}__other`]).filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 200),
      };
    }
    case "nps": {
      const n = nums(vals);
      const p = n.filter((x) => x >= 9).length, d = n.filter((x) => x <= 6).length;
      return { kind: "nps", n: n.length, promoters: p, passives: n.length - p - d, detractors: d, score: n.length ? Math.round(((p - d) / n.length) * 100) : null };
    }
    case "number": case "slider": case "rating": {
      const n = nums(vals).sort((a, b) => a - b);
      const mean = n.length ? n.reduce((a, b) => a + b, 0) / n.length : null;
      const median = n.length ? (n.length % 2 ? n[(n.length - 1) / 2] : (n[n.length / 2 - 1] + n[n.length / 2]) / 2) : null;
      let buckets: { label: string; count: number }[] = [];
      if (n.length) {
        const lo = n[0], hi = n[n.length - 1];
        if (q.type === "rating" || hi - lo <= 10) {
          const keys = [...new Set(n)];
          buckets = keys.map((k) => ({ label: String(+k.toFixed(2)), count: n.filter((x) => x === k).length }));
        } else {
          const w = (hi - lo) / 5;
          buckets = Array.from({ length: 5 }, (_, i) => ({ label: `${+(lo + i * w).toPrecision(3)}–${+(lo + (i + 1) * w).toPrecision(3)}`, count: n.filter((x) => (i === 4 ? x >= lo + i * w : x >= lo + i * w && x < lo + (i + 1) * w)).length }));
        }
      }
      return { kind: "numeric", n: n.length, mean, median, min: n[0] ?? null, max: n.at(-1) ?? null, buckets };
    }
    case "matrix": {
      const cols = q.options ?? [];
      return {
        kind: "matrix", n: vals.length, columns: cols.map((c) => c.label),
        rows: (q.rows ?? []).map((r) => {
          const picks = vals.map((v) => (v as Record<string, string>)[r.value]).filter(Boolean);
          const scores = picks.map((p) => cols.find((c) => c.value === p)?.score).filter((x): x is number => x !== undefined);
          return { value: r.value, label: r.label, counts: cols.map((c) => picks.filter((p) => p === c.value).length), avgScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
        }),
      };
    }
    case "ranking": {
      const lists = vals.filter(Array.isArray) as string[][];
      return { kind: "ranking", n: lists.length, items: (q.options ?? []).map((o) => {
        const ranks = lists.map((l) => l.indexOf(o.value) + 1).filter((x) => x > 0);
        return { value: o.value, label: o.label, avgRank: ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null };
      }).sort((a, b) => (a.avgRank ?? 99) - (b.avgRank ?? 99)) };
    }
    case "file": return { kind: "files", n: vals.length };
    default: return { kind: "text", n: vals.length, samples: vals.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).slice(-30).reverse() };
  }
}

/** Flatten responses into a table for CSV / Excel export. */
export function exportTable(def: TemplateDefinition, subs: { vendor?: { name: string; code: string | null } | null; respondent?: unknown; periodKey: string; status: string; submittedAt: Date | null; answers: unknown }[]) {
  const qs = allQuestions(def).filter((q) => q.type !== "computed");
  const header = ["Respondent", "Vendor code", "Period", "Status", "Submitted at"];
  const cols: { title: string; get: (a: Record<string, unknown>) => unknown }[] = [];
  const label = (q: Question, v: unknown) => (v === OTHER ? "Other" : q.options?.find((o) => o.value === v)?.label ?? v);
  for (const q of qs) {
    if (q.type === "matrix") for (const r of q.rows ?? []) cols.push({ title: `${q.label} — ${r.label}`, get: (a) => label(q, (a[q.key] as Record<string, string> | undefined)?.[r.value]) });
    else if (q.type === "file") cols.push({ title: `${q.label} (files)`, get: (a) => (Array.isArray(a[q.key]) ? (a[q.key] as unknown[]).length : 0) });
    else if (q.type === "daterange") cols.push({ title: q.label, get: (a) => { const r = a[q.key] as { start?: string; end?: string } | undefined; return r ? `${r.start ?? ""} – ${r.end ?? ""}` : ""; } });
    else if (q.type === "checkbox" || q.type === "ranking") cols.push({ title: q.label, get: (a) => (Array.isArray(a[q.key]) ? (a[q.key] as unknown[]).map((v) => label(q, v)).join("; ") : "") });
    else cols.push({ title: q.label + (q.unit ? ` (${q.unit})` : ""), get: (a) => label(q, a[q.key]) });
    if (q.allowOther) cols.push({ title: `${q.label} — other`, get: (a) => a[`${q.key}__other`] });
  }
  const rows = subs.map((s) => {
    const a = (s.answers ?? {}) as Record<string, unknown>;
    return [respondentLabel(s), s.vendor?.code ?? "", s.periodKey.startsWith("PUB-") ? "" : s.periodKey, s.status, s.submittedAt ? s.submittedAt.toISOString() : "", ...cols.map((c) => { const v = c.get(a); return v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : (v as string | number | boolean); })];
  });
  return { header: [...header, ...cols.map((c) => c.title)], rows };
}

export function toCsv(header: string[], rows: unknown[][]) {
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}

// ---------- Filters & cross-tabs ----------

export const CHOICE_TYPES = ["radio", "select", "checkbox", "boolean"] as const;
export const isChoice = (q: Question) => (CHOICE_TYPES as readonly string[]).includes(q.type);

/** The answer options of a choice question (boolean -> Yes/No, plus "Other" when enabled). */
export function choiceOptions(q: Question): { value: string; label: string }[] {
  if (q.type === "boolean") return [{ value: "true", label: "Yes" }, { value: "false", label: "No" }];
  return [...(q.options ?? []).map((o) => ({ value: o.value, label: o.label })), ...(q.allowOther ? [{ value: OTHER, label: "Other" }] : [])];
}

/** Values a response picked for a choice question, as strings (checkbox -> many). */
export function picked(q: Question, answers: Record<string, unknown>): string[] {
  const v = answers[q.key];
  if (empty(v)) return [];
  return (Array.isArray(v) ? v : [v]).map(String);
}

export interface ResultFilters {
  /** only responses where question `key` has answer `value` (checkbox: includes it) */
  answer?: { key: string; value: string };
  /** inclusive YYYY-MM-DD bounds on submittedAt (UTC days) */
  from?: string;
  to?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Read filters from URL search params (`fq=key:value`, `from`, `to`); invalid parts are ignored. */
export function parseFilters(def: TemplateDefinition, sp: { get(k: string): string | null } | Record<string, string | undefined>): ResultFilters {
  const get = (k: string) => (typeof (sp as { get?: unknown }).get === "function" ? (sp as { get(k: string): string | null }).get(k) : (sp as Record<string, string | undefined>)[k]) ?? "";
  const f: ResultFilters = {};
  const fq = get("fq");
  const i = fq.indexOf(":");
  if (i > 0) {
    const key = fq.slice(0, i), value = fq.slice(i + 1);
    const q = allQuestions(def).find((x) => x.key === key);
    if (q && isChoice(q) && choiceOptions(q).some((o) => o.value === value)) f.answer = { key, value };
  }
  const from = get("from"), to = get("to");
  if (DAY.test(from) && !Number.isNaN(Date.parse(from))) f.from = from;
  if (DAY.test(to) && !Number.isNaN(Date.parse(to))) f.to = to;
  return f;
}

/** Search-param form of the filters (for links such as exports). */
export function filterParams(f: ResultFilters): Record<string, string> {
  return { ...(f.answer ? { fq: `${f.answer.key}:${f.answer.value}` } : {}), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}) };
}

/** Apply answer + submittedAt date filters. With a date filter, responses never submitted are excluded. */
export function applyFilters<T extends { answers: unknown; submittedAt: Date | null }>(def: TemplateDefinition, subs: T[], f: ResultFilters): T[] {
  const q = f.answer ? allQuestions(def).find((x) => x.key === f.answer!.key) : undefined;
  const lo = f.from ? Date.parse(`${f.from}T00:00:00.000Z`) : null;
  const hi = f.to ? Date.parse(`${f.to}T23:59:59.999Z`) : null;
  return subs.filter((s) => {
    if (q && !picked(q, (s.answers ?? {}) as Record<string, unknown>).includes(f.answer!.value)) return false;
    if (lo !== null || hi !== null) {
      if (!s.submittedAt) return false;
      const t = s.submittedAt.getTime();
      if (lo !== null && t < lo) return false;
      if (hi !== null && t > hi) return false;
    }
    return true;
  });
}

export interface CrossTab {
  rows: { value: string; label: string; counts: number[]; total: number; pct: (number | null)[] }[];
  columns: { value: string; label: string; total: number }[];
  /** responses that answered both questions */
  n: number;
}

/**
 * Cross-tab of two choice questions: count of responses picking row option A and column option B.
 * Multi-select answers count once per picked pair. Row % = count / responses in that row that answered the column question.
 */
export function crossTab(qa: Question, qb: Question, responses: Record<string, unknown>[]): CrossTab {
  const ra = choiceOptions(qa), cb = choiceOptions(qb);
  const counts = ra.map(() => cb.map(() => 0));
  const rowN = ra.map(() => 0);
  const colN = cb.map(() => 0);
  let n = 0;
  for (const r of responses) {
    const a = picked(qa, r), b = picked(qb, r);
    if (!a.length || !b.length) continue;
    n++;
    const ai = [...new Set(a)].map((v) => ra.findIndex((o) => o.value === v)).filter((x) => x >= 0);
    const bi = [...new Set(b)].map((v) => cb.findIndex((o) => o.value === v)).filter((x) => x >= 0);
    for (const i of ai) { rowN[i]++; for (const j of bi) counts[i][j]++; }
    for (const j of bi) colN[j]++;
  }
  return {
    n,
    columns: cb.map((c, j) => ({ ...c, total: colN[j] })),
    rows: ra.map((o, i) => ({ ...o, counts: counts[i], total: rowN[i], pct: counts[i].map((c) => (rowN[i] ? Math.round((c / rowN[i]) * 1000) / 10 : null)) })),
  };
}
