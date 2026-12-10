import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { respondentLabel } from "@/lib/types";
import { PageHeader, Stat, GradeBadge, Sparkline, StatusBadge, fmtDate, Empty } from "@/components/ui";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ welcome?: string; denied?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const orgId = user.orgId;
  const [vendors, open, toReview, overdue, scores, recent] = await Promise.all([
    db.vendor.count({ where: { orgId, status: "ACTIVE" } }),
    db.submission.count({ where: { orgId, status: { in: ["PENDING", "IN_PROGRESS", "CHANGES_REQUESTED"] } } }),
    db.submission.count({ where: { orgId, status: "SUBMITTED" } }),
    db.submission.count({ where: { orgId, status: { in: ["PENDING", "IN_PROGRESS", "CHANGES_REQUESTED"] }, dueDate: { lt: new Date() } } }),
    db.scoreResult.findMany({ where: { orgId }, orderBy: { periodEnd: "asc" }, include: { vendor: true } }),
    db.submission.findMany({ where: { orgId }, orderBy: { updatedAt: "desc" }, take: 8, include: { vendor: true, campaign: true } }),
  ]);
  const byVendor = new Map<string, { name: string; id: string; history: number[]; grade: string; total: number }>();
  for (const s of scores) {
    const v = byVendor.get(s.vendorId) ?? { name: s.vendor.name, id: s.vendorId, history: [], grade: s.grade, total: s.total };
    v.history.push(s.total); v.grade = s.grade; v.total = s.total;
    byVendor.set(s.vendorId, v);
  }
  const board = [...byVendor.values()].sort((a, b) => b.total - a.total);
  const submittedTotal = await db.submission.count({ where: { orgId, status: { in: ["SUBMITTED", "APPROVED"] } } });
  const allTotal = await db.submission.count({ where: { orgId } });

  return (
    <>
      {sp.welcome && <div className="card mb-6 border-brand-100 bg-brand-50 p-4 text-sm">Welcome! We created a starter rating framework and a <Link className="underline" href="/templates">“Monthly ESG &amp; performance”</Link> template. Next: <Link className="underline" href="/vendors">add vendors</Link>, then <Link className="underline" href="/campaigns/new">schedule a survey</Link>.</div>}
      {sp.denied && <div className="card mb-6 border-red-200 bg-red-50 p-3 text-sm text-red-800">You don&apos;t have permission for that page.</div>}
      <PageHeader title="Dashboard" subtitle={`${user.org.name} · vendor data health at a glance`} />
      <div data-tour="dash-stats" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Active vendors" value={vendors} />
        <Stat label="Response rate" value={allTotal ? `${Math.round((submittedTotal / allTotal) * 100)}%` : "—"} hint={`${submittedTotal} of ${allTotal} requests`} />
        <Stat label="Awaiting review" value={toReview} hint={<Link href="/reviews" className="underline">Open queue</Link>} />
        <Stat label="Overdue" value={overdue} hint={`${open} open requests`} />
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-5">
        <section className="card lg:col-span-3">
          <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Vendor leaderboard</h2>
          {board.length ? (
            <table className="table">
              <thead><tr><th>Vendor</th><th>Latest</th><th>Trend</th></tr></thead>
              <tbody>{board.map((v) => (
                <tr key={v.id}><td><Link href={`/vendors/${v.id}`} className="font-medium hover:underline">{v.name}</Link></td><td><GradeBadge grade={v.grade} score={v.total} /></td><td><Sparkline values={v.history} /></td></tr>
              ))}</tbody>
            </table>
          ) : <div className="p-6 text-sm text-stone-500">Scores appear here once submissions are approved.</div>}
        </section>
        <section className="card lg:col-span-2">
          <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Recent activity</h2>
          {recent.length ? (
            <ul className="divide-y divide-line/60">{recent.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div className="min-w-0"><Link href={`/reviews/${s.id}`} className="block truncate font-medium hover:underline">{respondentLabel(s)}</Link><div className="truncate text-xs text-stone-500">{s.campaign.name} · {s.periodKey} · due {fmtDate(s.dueDate)}</div></div>
                <StatusBadge status={s.status} />
              </li>))}
            </ul>
          ) : <div className="p-4"><Empty title="No survey requests yet" href="/campaigns/new" cta="Schedule a survey" /></div>}
        </section>
      </div>
    </>
  );
}
