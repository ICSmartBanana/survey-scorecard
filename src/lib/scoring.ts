import { evaluateAll, evaluateNumber, type Context } from "./formula";
import { allQuestions, type Scoring, type TemplateDefinition } from "./types";

export interface ParamDef { key: string; name: string; groupKey?: string | null; weight: number; expression: string; scoring: Scoring }
export interface GroupDef { key: string; name: string; parentKey?: string | null; weight: number }

export interface ScoreOutput {
  metrics: Record<string, number | null>;
  parameters: Record<string, { name: string; raw: number | null; score: number | null; weight: number; group?: string | null; error?: string }>;
  groups: Record<string, { name: string; score: number | null; weight: number; parent?: string | null }>;
  total: number | null;
  grade: string;
  coverage: number; // share of total weight that had data
}

const fin = (n: number) => (Number.isFinite(n) ? n : null);

/** Turn raw answers into a formula context (typed values + option scores + period info). */
export function buildContext(def: TemplateDefinition, answers: Record<string, unknown>, extra: Context = {}): Context {
  const ctx: Context = { ...extra };
  const scores: Record<string, number> = {};
  for (const q of allQuestions(def)) {
    const v = answers[q.key];
    switch (q.type) {
      case "number": case "rating": case "slider": case "nps":
        ctx[q.key] = v === undefined || v === null || v === "" ? null : Number(v); break;
      case "boolean":
        ctx[q.key] = v === true || v === "true" || v === "yes"; break;
      case "checkbox": {
        const arr = Array.isArray(v) ? v : v ? [v] : [];
        ctx[q.key] = arr;
        if (q.options?.some((o) => o.score !== undefined))
          scores[q.key] = arr.reduce((s: number, x) => s + (q.options!.find((o) => o.value === x)?.score ?? 0), 0);
        break;
      }
      case "select": case "radio": {
        ctx[q.key] = v ?? null;
        const o = q.options?.find((o) => o.value === v);
        if (o?.score !== undefined) scores[q.key] = o.score;
        break;
      }
      case "file":
        ctx[q.key] = Array.isArray(v) ? v.length : v ? 1 : 0; break;
      case "matrix": {
        const m = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, string>;
        ctx[q.key] = m;
        if (q.options?.some((o) => o.score !== undefined)) {
          const rowScores = Object.values(m).map((c) => q.options!.find((o) => o.value === c)?.score).filter((x): x is number => x !== undefined);
          if (rowScores.length) scores[q.key] = rowScores.reduce((a, b) => a + b, 0) / rowScores.length;
        }
        break;
      }
      case "ranking":
        ctx[q.key] = Array.isArray(v) ? v : []; break;
      case "computed":
        break; // evaluated with metrics
      default:
        ctx[q.key] = v ?? null;
    }
  }
  ctx.__scores = scores;
  return ctx;
}

export function applyScoring(raw: number, s: Scoring): number | null {
  if (!Number.isFinite(raw)) return null;
  let out: number;
  if (s.method === "linear") {
    const span = s.max - s.min;
    if (span === 0) return null;
    const t = (raw - s.min) / span;
    out = (s.higherIsBetter ? t : 1 - t) * 100;
  } else if (s.method === "bands") {
    const bands = [...s.bands].sort((a, b) => b.gte - a.gte);
    if (s.higherIsBetter === false) {
      // lower is better: bands read as "value <= gte gets score"
      const asc = [...s.bands].sort((a, b) => a.gte - b.gte);
      out = asc.find((b) => raw <= b.gte)?.score ?? 0;
    } else {
      out = bands.find((b) => raw >= b.gte)?.score ?? 0;
    }
  } else {
    out = evaluateNumber(s.expression, { value: raw });
    if (!Number.isFinite(out)) return null;
  }
  return Math.max(0, Math.min(100, out));
}

export function grade(total: number | null): string {
  if (total === null) return "N/A";
  if (total >= 85) return "A";
  if (total >= 70) return "B";
  if (total >= 55) return "C";
  if (total >= 40) return "D";
  return "E";
}

function weighted(items: { score: number | null; weight: number }[]): { score: number | null; covered: number; total: number } {
  let s = 0, w = 0, total = 0;
  for (const it of items) {
    total += it.weight;
    if (it.score === null) continue;
    s += it.score * it.weight;
    w += it.weight;
  }
  return { score: w > 0 ? s / w : null, covered: w, total };
}

export function computeScore(
  def: TemplateDefinition,
  params: ParamDef[],
  groups: GroupDef[],
  answers: Record<string, unknown>,
  extra: Context = {},
): ScoreOutput {
  const ctx = buildContext(def, answers, extra);
  const formulas = [
    ...allQuestions(def).filter((q) => q.type === "computed" && q.expression).map((q) => ({ key: q.key, expression: q.expression! })),
    ...def.metrics,
  ];
  const metricsRaw = evaluateAll(formulas, ctx);
  const metrics: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(metricsRaw)) { metrics[k] = fin(v); ctx[k] = v; }

  const parameters: ScoreOutput["parameters"] = {};
  for (const p of params) {
    try {
      const raw = fin(evaluateNumber(p.expression, ctx));
      parameters[p.key] = { name: p.name, raw, score: raw === null ? null : applyScoring(raw, p.scoring), weight: p.weight, group: p.groupKey };
    } catch (e) {
      parameters[p.key] = { name: p.name, raw: null, score: null, weight: p.weight, group: p.groupKey, error: (e as Error).message };
    }
  }

  // Groups: bottom-up weighted average of child parameters and child groups (missing data is excluded and re-normalised).
  const out: ScoreOutput["groups"] = {};
  const resolve = (g: GroupDef, seen: Set<string>): number | null => {
    if (out[g.key]) return out[g.key].score;
    if (seen.has(g.key)) throw new Error(`Circular group nesting at ${g.key}`);
    seen.add(g.key);
    const items = [
      ...params.filter((p) => p.groupKey === g.key).map((p) => ({ score: parameters[p.key].score, weight: p.weight })),
      ...groups.filter((c) => c.parentKey === g.key).map((c) => ({ score: resolve(c, seen), weight: c.weight })),
    ];
    const r = weighted(items);
    out[g.key] = { name: g.name, score: r.score, weight: g.weight, parent: g.parentKey };
    return r.score;
  };
  groups.forEach((g) => resolve(g, new Set()));

  const top = [
    ...groups.filter((g) => !g.parentKey).map((g) => ({ score: out[g.key].score, weight: g.weight })),
    ...params.filter((p) => !p.groupKey).map((p) => ({ score: parameters[p.key].score, weight: p.weight })),
  ];
  const t = weighted(top);
  const total = t.score === null ? null : Math.round(t.score * 10) / 10;
  return { metrics, parameters, groups: out, total, grade: grade(total), coverage: t.total ? t.covered / t.total : 0 };
}
