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
