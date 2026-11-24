import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { GradeBadge, StatusBadge, fmtDate } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { groupLines, paramLines, trendGeometry, delta, type GroupResult, type ParamResult } from "@/lib/scorecard";

type CheckRow = { code: string; level: "pass" | "warn" | "fail"; message: string };

export const metadata = { title: "Vendor scorecard" };

function Change({ value, className = "" }: { value: number | null; className?: string }) {
  if (value === null) return <span className={`text-stone-400 ${className}`}>—</span>;
  const tone = value > 0.05 ? "text-emerald-700" : value < -0.05 ? "text-rose-700" : "text-stone-500";
  return <span className={`tabular-nums ${tone} ${className}`}>{value > 0 ? "▲ +" : value < 0 ? "▼ " : "■ "}{value.toFixed(1)}</span>;
}

function TrendChart({ points }: { points: { label: string; value: number; grade: string }[] }) {
  if (!points.length) return <p className="text-sm text-stone-500">No scored periods yet.</p>;
  const W = 680, H = 200;
  const g = trendGeometry(points, { width: W, height: H, pad: { l: 34, r: 48, t: 14, b: 26 } });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Score trend: ${points.map((p) => `${p.label} ${p.value.toFixed(0)}`).join(", ")}`}>
      {g.yTicks.map((t) => (
        <g key={t.v}>
          <line x1={34} x2={W - 48} y1={t.y} y2={t.y} stroke="#ece3d7" strokeWidth={1} />
          <text x={28} y={t.y + 3.5} textAnchor="end" fontSize="10" fill="#78716c">{t.v}</text>
        </g>
      ))}
      {g.bands.map((b, i) => (
        <g key={b.v}>
          <line x1={34} x2={W - 48} y1={b.y} y2={b.y} stroke="#c9bfb2" strokeWidth={0.8} strokeDasharray="3 4" />
          <text x={W - 44} y={b.y + 3} textAnchor="start" fontSize="9" fill="#a8a29e">{"ABCD"[i]} ≥ {b.v}</text>
        </g>
      ))}
      <path d={g.path} fill="none" stroke="#4f7a64" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
      {g.pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={3.5} fill="#fff" stroke="#4f7a64" strokeWidth={2} />
          {(i === g.pts.length - 1 || g.pts.length <= 12) && <text x={p.x} y={p.y - 8} textAnchor="middle" fontSize="10" fill="#3d3a36" fontWeight={i === g.pts.length - 1 ? 700 : 400}>{p.value.toFixed(0)}</text>}
        </g>
      ))}
      {g.xLabels.map((p) => <text key={p.label} x={p.x} y={H - 8} textAnchor="middle" fontSize="10" fill="#78716c">{p.label}</text>)}
    </svg>
  );
}

export default async function VendorReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const vendor = await db.vendor.findFirst({
    where: { id, orgId: user.orgId },
    include: { scores: { orderBy: { periodEnd: "asc" } } },
  });
  if (!vendor) notFound();
  const [flagged, evidence, awaiting] = await Promise.all([
    db.attachment.findMany({
      where: { reviewStatus: "PENDING", status: { in: ["EXTRACTED", "FAILED"] }, submission: { orgId: user.orgId, vendorId: vendor.id } },
      orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, filename: true, checks: true, status: true, error: true, submission: { select: { id: true, periodKey: true, campaign: { select: { name: true } } } } },
    }),
    db.attachment.findMany({
      where: { submission: { orgId: user.orgId, vendorId: vendor.id } },
      orderBy: { createdAt: "desc" }, take: 12,
      select: { id: true, filename: true, documentType: true, reviewStatus: true, createdAt: true, checks: true, submission: { select: { periodKey: true } } },
    }),
    db.submission.count({ where: { orgId: user.orgId, vendorId: vendor.id, status: "SUBMITTED" } }),
  ]);

  const latest = vendor.scores.at(-1);
  const prev = vendor.scores.at(-2);
  const groups = latest ? groupLines(latest.groups as Record<string, GroupResult>, prev?.groups as Record<string, GroupResult> | undefined) : [];
  const params_ = latest ? paramLines(latest.parameters as Record<string, ParamResult>, latest.groups as Record<string, GroupResult>, prev?.parameters as Record<string, ParamResult> | undefined) : [];
  const flags = flagged.flatMap((a) => [
    ...((a.checks as CheckRow[] | null) ?? []).filter((c) => c.level !== "pass").map((c) => ({ ...c, a })),
    ...(a.status === "FAILED" ? [{ code: "failed", level: "fail" as const, message: `Could not be read: ${a.error ?? "unknown error"}`, a }] : []),
  ]).sort((x, y) => (x.level === y.level ? 0 : x.level === "fail" ? -1 : 1));
  const meta = [vendor.code, vendor.category, vendor.country].filter(Boolean).join(" · ");

  return (
    <div className="scorecard">
      {/* A4 portrait, small margins; only applies while this page is mounted. */}
      <style>{`@page { size: A4 portrait; margin: 12mm 12mm 14mm; }
@media print {
  html, body { background: #fff !important; background-image: none !important; }
  .scorecard section { break-inside: avoid; }
  .scorecard .card { box-shadow: none !important; backdrop-filter: none !important; background: #fff !important; }
  .scorecard a { color: inherit; text-decoration: none; }
}`}</style>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/vendors/${vendor.id}`} className="text-sm text-stone-500 hover:underline">← Back to {vendor.name}</Link>
        <PrintButton />
      </div>

      <article className="mx-auto max-w-[210mm] space-y-5 text-[13px] print:max-w-none print:space-y-4">
        <header className="card flex flex-wrap items-start justify-between gap-4 p-5">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-stone-500">{user.org.name} · Vendor scorecard</div>
            <h1 className="mt-1 text-4xl leading-none">{vendor.name}</h1>
            <div className="mt-1.5 text-sm text-stone-500">{meta || "Vendor"}{vendor.status !== "ACTIVE" && <> · <StatusBadge status={vendor.status} /></>}</div>
            <div className="mt-1 text-xs text-stone-400">Generated {fmtDate(new Date())} by {user.name}{latest && <> · latest period {latest.periodKey}</>}</div>
          </div>
          <div className="text-right">
            <div className="text-xs font-bold uppercase tracking-wide text-stone-500">Current grade</div>
            {latest ? (
              <div className="mt-1 flex items-center justify-end gap-3">
                <span className="scale-150 origin-right"><GradeBadge grade={latest.grade} /></span>
                <span className="font-hand text-5xl font-bold tabular-nums leading-none">{latest.total.toFixed(1)}</span>
              </div>
            ) : <div className="mt-1 text-sm text-stone-500">Not yet rated</div>}
            {latest && prev && <div className="mt-1 text-xs">vs {prev.periodKey} ({prev.total.toFixed(1)}, {prev.grade}): <Change value={delta(latest.total, prev.total)} /></div>}
          </div>
        </header>

        <section className="card p-5">
          <h2 className="text-2xl">Score trend</h2>
          <p className="mb-2 text-xs text-stone-500">{vendor.scores.length} rated period{vendor.scores.length === 1 ? "" : "s"}{vendor.scores.length > 1 && <> · {vendor.scores[0].periodKey} – {latest!.periodKey}</>}</p>
          <TrendChart points={vendor.scores.map((s) => ({ label: s.periodKey, value: s.total, grade: s.grade }))} />
        </section>

        {latest && (
          <section className="card overflow-hidden">
            <h2 className="border-b border-line/60 px-5 py-3 text-2xl">Group scores <span className="text-base font-normal text-stone-500">· {latest.periodKey}{prev && ` vs ${prev.periodKey}`}</span></h2>
            <table className="table">
              <thead><tr><th>Group</th><th className="text-right">Weight</th><th className="text-right">Score</th><th className="text-right">Previous</th><th className="text-right">Change</th></tr></thead>
              <tbody>{groups.map((g) => (
                <tr key={g.key}>
                  <td style={{ paddingLeft: `${1 + g.depth * 1.25}rem` }} className={g.depth ? "text-stone-600" : "font-semibold"}>{g.name}</td>
                  <td className="text-right tabular-nums">{g.weight}</td>
                  <td className="text-right tabular-nums">{g.score === null ? <span className="text-stone-400">no data</span> : g.score.toFixed(1)}</td>
                  <td className="text-right tabular-nums text-stone-500">{g.previous === null ? "—" : g.previous.toFixed(1)}</td>
                  <td className="text-right"><Change value={g.change} /></td>
                </tr>
              ))}
              <tr className="font-semibold"><td>Overall</td><td /><td className="text-right tabular-nums">{latest.total.toFixed(1)}</td><td className="text-right tabular-nums text-stone-500">{prev ? prev.total.toFixed(1) : "—"}</td><td className="text-right"><Change value={delta(latest.total, prev?.total)} /></td></tr>
              </tbody>
            </table>
          </section>
        )}

        {latest && (
          <section className="card overflow-hidden">
            <h2 className="border-b border-line/60 px-5 py-3 text-2xl">Parameter breakdown <span className="text-base font-normal text-stone-500">· {latest.periodKey}</span></h2>
            <table className="table">
              <thead><tr><th>Parameter</th><th>Group</th><th className="text-right">Raw value</th><th className="text-right">Score</th><th className="text-right">Previous</th><th className="text-right">Change</th></tr></thead>
              <tbody>{params_.map((p) => (
                <tr key={p.key}>
                  <td>{p.name}</td><td className="text-stone-500">{p.group ?? "—"}</td>
                  <td className="text-right tabular-nums">{p.raw === null ? <span className="text-stone-400">no data</span> : +p.raw.toFixed(2)}</td>
                  <td className="text-right tabular-nums">{p.score === null ? "—" : p.score.toFixed(0)}</td>
                  <td className="text-right tabular-nums text-stone-500">{p.previous === null ? "—" : p.previous.toFixed(0)}</td>
                  <td className="text-right"><Change value={p.change} /></td>
                </tr>
              ))}</tbody>
            </table>
          </section>
        )}

        <section className="card overflow-hidden">
          <h2 className="border-b border-line/60 px-5 py-3 text-2xl">Open review flags</h2>
          {awaiting > 0 && <p className="border-b border-line/60 px-5 py-2 text-xs text-stone-600">{awaiting} submission{awaiting === 1 ? " is" : "s are"} awaiting review.</p>}
          {flags.length ? (
            <table className="table">
              <thead><tr><th>Level</th><th>Period</th><th>Document</th><th>Finding</th></tr></thead>
              <tbody>{flags.slice(0, 25).map((f, i) => (
                <tr key={i}>
                  <td><StatusBadge status={f.level} /></td>
                  <td className="whitespace-nowrap">{f.a.submission.periodKey}</td>
                  <td className="max-w-[12rem] truncate"><Link href={`/reviews/${f.a.submission.id}`} className="hover:underline">{f.a.filename}</Link></td>
                  <td>{f.message}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="px-5 py-4 text-sm text-stone-500">No open flags — all evidence has been reviewed or passed every check.</p>}
          {flags.length > 25 && <p className="px-5 py-2 text-xs text-stone-500">+ {flags.length - 25} more in the review queue.</p>}
        </section>

        <section className="card overflow-hidden">
          <h2 className="border-b border-line/60 px-5 py-3 text-2xl">Recent evidence</h2>
          {evidence.length ? (
            <table className="table">
              <thead><tr><th>Received</th><th>Period</th><th>Document</th><th>Type</th><th>Review</th></tr></thead>
              <tbody>{evidence.map((e) => {
                const n = ((e.checks as CheckRow[] | null) ?? []).filter((c) => c.level !== "pass").length;
                return (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{fmtDate(e.createdAt)}</td><td>{e.submission.periodKey}</td>
                    <td className="max-w-[14rem] truncate">{e.filename}</td><td className="text-stone-600">{e.documentType ?? "—"}</td>
                    <td className="whitespace-nowrap"><StatusBadge status={e.reviewStatus} />{n > 0 && <span className="ml-1 text-xs text-amber-700">{n} flag{n === 1 ? "" : "s"}</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          ) : <p className="px-5 py-4 text-sm text-stone-500">No documents uploaded yet.</p>}
        </section>

        <footer className="pb-2 text-center text-[11px] text-stone-400">Scores are weighted 0–100 per the organization&apos;s rating framework; grades A ≥ 85, B ≥ 70, C ≥ 55, D ≥ 40, E below. Missing data is excluded and weights re-normalised.</footer>
      </article>
    </div>
  );
}
