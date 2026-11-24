import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applyFilters, choiceOptions, crossTab, filterParams, isChoice, parseFilters, summarize, type CrossTab, type Summary } from "@/lib/results";
import { allQuestions, type TemplateDefinition } from "@/lib/types";
import { PageHeader } from "@/components/ui";

function Bar({ label, count, total }: { label: string; count: number; total: number }) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(6rem,14rem)_1fr_4.5rem] items-center gap-3 text-sm">
      <span className="truncate">{label}</span>
      <div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brand-500/80" style={{ width: `${pct}%` }} /></div>
      <span className="text-right tabular-nums text-stone-600">{count} · {pct}%</span>
    </div>
  );
}

function SummaryView({ s }: { s: Summary }) {
  switch (s.kind) {
    case "choice": return <div className="space-y-1.5">{s.counts.map((c) => <Bar key={c.value} label={c.label} count={c.count} total={s.total} />)}{s.other.length > 0 && <p className="pt-1 text-xs text-stone-500">Other: {Object.entries(s.other.reduce<Record<string, number>>((m, o) => { const k = o.trim(); m[k] = (m[k] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([o, n]) => `“${o}”${n > 1 ? ` ×${n}` : ""}`).join(", ")}</p>}</div>;
    case "nps": return (
      <div className="flex flex-wrap items-center gap-6">
        <div><div className="font-hand text-6xl leading-none">{s.score ?? "—"}</div><div className="text-xs text-stone-500">NPS · {s.n} responses</div></div>
        <div className="min-w-64 flex-1 space-y-1.5"><Bar label="Promoters (9–10)" count={s.promoters} total={s.n} /><Bar label="Passives (7–8)" count={s.passives} total={s.n} /><Bar label="Detractors (0–6)" count={s.detractors} total={s.n} /></div>
      </div>
    );
    case "numeric": return (
      <div>
        <div className="mb-2 flex flex-wrap gap-5 text-sm">{([["Responses", s.n], ["Average", s.mean], ["Median", s.median], ["Min", s.min], ["Max", s.max]] as const).map(([l, v]) => <div key={l}><div className="text-xs text-stone-500">{l}</div><div className="font-semibold tabular-nums">{v === null ? "—" : +Number(v).toFixed(2)}</div></div>)}</div>
        <div className="space-y-1">{s.buckets.map((b) => <Bar key={b.label} label={b.label} count={b.count} total={s.n} />)}</div>
      </div>
    );
    case "matrix": return (
      <div className="overflow-x-auto"><table className="table"><thead><tr><th /> {s.columns.map((c) => <th key={c} className="text-center">{c}</th>)}<th className="text-right">Avg score</th></tr></thead>
        <tbody>{s.rows.map((r) => <tr key={r.value}><td>{r.label}</td>{r.counts.map((c, i) => <td key={i} className="text-center tabular-nums">{c}</td>)}<td className="text-right tabular-nums">{r.avgScore === null ? "—" : r.avgScore.toFixed(0)}</td></tr>)}</tbody></table></div>
    );
    case "ranking": return <ol className="space-y-1 text-sm">{s.items.map((i, n) => <li key={i.value}><span className="font-hand mr-2 text-xl text-brand-600">{n + 1}</span>{i.label} <span className="text-xs text-stone-500">avg rank {i.avgRank === null ? "—" : i.avgRank.toFixed(1)}</span></li>)}</ol>;
    case "files": return <p className="text-sm">{s.n} responses included files.</p>;
    case "text": return s.samples.length ? <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">{s.samples.map((t, i) => <li key={i} className="rounded-xl bg-paper px-3 py-1.5">{t}</li>)}</ul> : <p className="text-sm text-stone-400">No answers yet.</p>;
  }
}

function CrossTabView({ t, rowLabel, colLabel }: { t: CrossTab; rowLabel: string; colLabel: string }) {
  if (!t.n) return <p className="text-sm text-stone-400">No responses answered both questions.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table" data-testid="crosstab">
        <thead><tr><th className="text-xs">{rowLabel} ↓ · {colLabel} →</th>{t.columns.map((c) => <th key={c.value} className="text-center">{c.label}</th>)}<th className="text-right">Total</th></tr></thead>
        <tbody>{t.rows.map((r) => (
          <tr key={r.value}><td>{r.label}</td>
            {r.counts.map((c, i) => <td key={i} className="text-center tabular-nums" style={r.pct[i] ? { background: `color-mix(in srgb, var(--color-brand-500) ${Math.round((r.pct[i] ?? 0) * 0.5)}%, transparent)` } : undefined}>{c}<div className="text-xs text-stone-500">{r.pct[i] === null ? "—" : `${r.pct[i]}%`}</div></td>)}
            <td className="text-right tabular-nums">{r.total}</td></tr>
        ))}</tbody>
        <tfoot><tr><td className="text-xs text-stone-500">Total</td>{t.columns.map((c) => <td key={c.value} className="text-center tabular-nums text-xs text-stone-500">{c.total}</td>)}<td className="text-right tabular-nums">{t.n}</td></tr></tfoot>
      </table>
      <p className="mt-1 text-xs text-stone-500">Counts with row % (share of each row&apos;s respondents). Multiple-choice answers count once per option picked, so rows can exceed 100%.</p>
    </div>
  );
}

export default async function Results({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ period?: string; all?: string; fq?: string; from?: string; to?: string; xa?: string; xb?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const c = await db.campaign.findFirst({ where: { id, orgId: user.orgId }, include: { templateVersion: true } });
  if (!c) notFound();
  const statuses = sp.all ? undefined : { in: ["SUBMITTED", "APPROVED"] };
  const periods = c.collector === "VENDORS" ? [...new Set((await db.submission.findMany({ where: { campaignId: id }, select: { periodKey: true }, orderBy: { periodEnd: "desc" } })).map((p) => p.periodKey))] : [];
  const period = sp.period ?? "";
  const def = c.templateVersion.definition as unknown as TemplateDefinition;
  const filters = parseFilters(def, sp);
  const allSubs = await db.submission.findMany({ where: { campaignId: id, orgId: user.orgId, ...(statuses ? { status: statuses } : {}), ...(period ? { periodKey: period } : {}) }, select: { answers: true, submittedAt: true } });
  const subs = applyFilters(def, allSubs, filters);
  const responses = subs.map((s) => s.answers as Record<string, unknown>);
  const q = (extra: Record<string, string>) => `?${new URLSearchParams({ ...(period ? { period } : {}), ...(sp.all ? { all: "1" } : {}), ...filterParams(filters), ...extra })}`;
  const choiceQs = allQuestions(def).filter(isChoice);
  const xa = choiceQs.find((x) => x.key === sp.xa), xb = choiceQs.find((x) => x.key === sp.xb);
  const filtered = !!(filters.answer || filters.from || filters.to);
  const plain = (s: string) => s.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, "[$1]");
  return (
    <>
      <PageHeader title="Results" subtitle={<><Link href={`/campaigns/${id}`} className="underline">{c.name}</Link> · {responses.length} {sp.all ? "responses (incl. in progress)" : "completed responses"}{filtered && ` (filtered from ${allSubs.length})`}</>}
        actions={<>
          <a className="btn-secondary" href={`/api/campaigns/${id}/export${q({ format: "csv" })}`}>Export CSV</a>
          <a className="btn-secondary" href={`/api/campaigns/${id}/export${q({ format: "xlsx" })}`}>Export Excel</a>
        </>} />
      <form className="card mb-6 space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-end gap-3">
          {periods.length > 0 && <div><label className="label">Period</label><select name="period" defaultValue={period} className="input w-44"><option value="">All periods</option>{periods.map((p) => <option key={p}>{p}</option>)}</select></div>}
          {choiceQs.length > 0 && (
            <div className="min-w-56 flex-1"><label className="label" htmlFor="fq">Only responses where</label>
              <select id="fq" name="fq" defaultValue={filters.answer ? `${filters.answer.key}:${filters.answer.value}` : ""} className="input">
                <option value="">Any answer</option>
                {choiceQs.map((cq) => <optgroup key={cq.key} label={plain(cq.label)}>{choiceOptions(cq).map((o) => <option key={o.value} value={`${cq.key}:${o.value}`}>{plain(cq.label).slice(0, 40)} = {o.label}</option>)}</optgroup>)}
              </select>
            </div>
          )}
          <div><label className="label" htmlFor="from">Submitted from</label><input id="from" type="date" name="from" defaultValue={filters.from} className="input w-40" /></div>
          <div><label className="label" htmlFor="to">to</label><input id="to" type="date" name="to" defaultValue={filters.to} className="input w-40" /></div>
          <label className="flex items-center gap-1.5 pb-2"><input type="checkbox" name="all" value="1" defaultChecked={!!sp.all} /> Include in-progress</label>
        </div>
        {choiceQs.length > 1 && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1"><label className="label" htmlFor="xa">Cross-tab rows</label><select id="xa" name="xa" defaultValue={xa?.key ?? ""} className="input"><option value="">—</option>{choiceQs.map((cq) => <option key={cq.key} value={cq.key}>{plain(cq.label)}</option>)}</select></div>
            <div className="min-w-48 flex-1"><label className="label" htmlFor="xb">by columns</label><select id="xb" name="xb" defaultValue={xb?.key ?? ""} className="input"><option value="">—</option>{choiceQs.map((cq) => <option key={cq.key} value={cq.key}>{plain(cq.label)}</option>)}</select></div>
          </div>
        )}
        <div className="flex gap-2"><button className="btn-primary btn-sm">Apply</button>{(filtered || xa || xb) && <Link className="btn-secondary btn-sm" href={`/campaigns/${id}/results${period || sp.all ? `?${new URLSearchParams({ ...(period ? { period } : {}), ...(sp.all ? { all: "1" } : {}) })}` : ""}`}>Clear filters</Link>}</div>
      </form>
      {xa && xb && xa.key !== xb.key && (
        <section className="card mb-4 p-4">
          <h2 className="text-2xl">Cross-tab: {plain(xa.label)} × {plain(xb.label)}</h2>
          <p className="mb-3 text-xs text-stone-500">{responses.length} responses after filters</p>
          <CrossTabView t={crossTab(xa, xb, responses)} rowLabel={plain(xa.label)} colLabel={plain(xb.label)} />
        </section>
      )}
      <div className="space-y-4">
        {allQuestions(def).filter((x) => x.type !== "computed").map((qq) => (
          <section key={qq.key} className="card p-4">
            <h2 className="text-2xl">{plain(qq.label)}</h2>
            <p className="mb-3 text-xs text-stone-500">{qq.type}{qq.answeredBy === "org" ? " · from connected systems" : ""}</p>
            <SummaryView s={summarize(qq, responses)} />
          </section>
        ))}
      </div>
    </>
  );
}
