/** Vendor scorecard: pure helpers for the printable report and the scores export. */

export type ParamResult = { name: string; raw: number | null; score: number | null; weight: number; group?: string | null; error?: string };
export type GroupResult = { name: string; score: number | null; weight: number; parent?: string | null };
export interface ScoreRow { periodKey: string; periodEnd: Date; total: number; grade: string; groups: unknown; parameters: unknown }

export const delta = (cur: number | null | undefined, prev: number | null | undefined): number | null =>
  cur === null || cur === undefined || prev === null || prev === undefined ? null : Math.round((cur - prev) * 10) / 10;

export interface GroupLine { key: string; name: string; depth: number; score: number | null; previous: number | null; change: number | null; weight: number }
export interface ParamLine { key: string; name: string; group: string | null; raw: number | null; score: number | null; previous: number | null; change: number | null; weight: number }

/** Groups in tree order (parents before children) with depth, compared with the previous period. */
export function groupLines(latest: Record<string, GroupResult>, previous?: Record<string, GroupResult> | null): GroupLine[] {
  const out: GroupLine[] = [];
  const walk = (parent: string | null, depth: number, seen: Set<string>) => {
    for (const [key, g] of Object.entries(latest)) {
      if ((g.parent ?? null) !== parent || seen.has(key)) continue;
      seen.add(key);
      const prev = previous?.[key]?.score ?? null;
      out.push({ key, name: g.name, depth, score: g.score, previous: prev, change: delta(g.score, prev), weight: g.weight });
      walk(key, depth + 1, seen);
    }
  };
  const seen = new Set<string>();
  walk(null, 0, seen);
  // Orphans (parent missing from this result) still get listed.
  for (const [key, g] of Object.entries(latest)) if (!seen.has(key)) out.push({ key, name: g.name, depth: 0, score: g.score, previous: previous?.[key]?.score ?? null, change: delta(g.score, previous?.[key]?.score), weight: g.weight });
  return out;
}

export function paramLines(latest: Record<string, ParamResult>, groups: Record<string, GroupResult>, previous?: Record<string, ParamResult> | null): ParamLine[] {
  return Object.entries(latest).map(([key, p]) => {
    const prev = previous?.[key]?.score ?? null;
    return { key, name: p.name, group: p.group ? groups[p.group]?.name ?? p.group : null, raw: p.raw, score: p.score, previous: prev, change: delta(p.score, prev), weight: p.weight };
  });
}

/** Geometry for the score-trend chart (scores 0–100 over periods, oldest first). */
export function trendGeometry(points: { label: string; value: number }[], o: { width: number; height: number; pad: { l: number; r: number; t: number; b: number } }) {
  const iw = o.width - o.pad.l - o.pad.r, ih = o.height - o.pad.t - o.pad.b;
  const x = (i: number) => o.pad.l + (points.length <= 1 ? iw / 2 : (i * iw) / (points.length - 1));
  const y = (v: number) => o.pad.t + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const pts = points.map((p, i) => ({ ...p, x: +x(i).toFixed(1), y: +y(p.value).toFixed(1) }));
  // Thin out x labels so they never collide (~ one per 56px).
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(iw / 56))));
  return {
    pts,
    path: pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" "),
    yTicks: [0, 25, 50, 75, 100].map((v) => ({ v, y: +y(v).toFixed(1) })),
    xLabels: pts.filter((_, i) => i % every === 0 || i === pts.length - 1),
    // Grade bands (A ≥ 85, B ≥ 70, C ≥ 55, D ≥ 40) as horizontal guide lines.
    bands: [85, 70, 55, 40].map((v) => ({ v, y: +y(v).toFixed(1) })),
  };
}

/** Export table: latest score per vendor with one column per group (tree order). */
export function scoresExportTable(
  vendors: { name: string; code: string | null; category: string | null; status: string; latest: ScoreRow | null }[],
  groups: { key: string; name: string; parentKey: string | null }[],
) {
  const ordered: { key: string; label: string }[] = [];
  const walk = (parent: string | null, path: string[]) => {
    for (const g of groups.filter((x) => (x.parentKey ?? null) === parent)) {
      if (ordered.some((o) => o.key === g.key)) continue;
      ordered.push({ key: g.key, label: [...path, g.name].join(" › ") });
      walk(g.key, [...path, g.name]);
    }
  };
  walk(null, []);
  for (const g of groups) if (!ordered.some((o) => o.key === g.key)) ordered.push({ key: g.key, label: g.name });
  const header = ["Vendor", "Code", "Category", "Status", "Period", "Period end", "Score", "Grade", ...ordered.map((g) => g.label)];
  const rows = vendors.map((v) => {
    const gs = (v.latest?.groups ?? {}) as Record<string, GroupResult>;
    const r = (n: number | null | undefined) => (n === null || n === undefined ? "" : Math.round(n * 10) / 10);
    return [
      v.name, v.code ?? "", v.category ?? "", v.status,
      v.latest?.periodKey ?? "", v.latest ? v.latest.periodEnd.toISOString().slice(0, 10) : "",
      r(v.latest?.total), v.latest?.grade ?? "",
      ...ordered.map((g) => r(gs[g.key]?.score)),
    ];
  });
  return { header, rows };
}
