import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { respondentLabel, type TemplateDefinition } from "@/lib/types";
import { crossChecks, crossCheckTolerance } from "@/lib/crosscheck";
import { PageHeader, StatusBadge, fmtDate, Empty } from "@/components/ui";

const TABS = [["SUBMITTED", "To review"], ["CHANGES_REQUESTED", "Changes requested"], ["APPROVED", "Approved"], ["ALL", "All"]] as const;

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireUser("submissions.review");
  const status = (await searchParams).status ?? "SUBMITTED";
  const subs = await db.submission.findMany({
    where: { orgId: user.orgId, campaign: { collector: "VENDORS" }, ...(status === "ALL" ? {} : { status }) },
    orderBy: [{ submittedAt: "desc" }, { updatedAt: "desc" }], take: 200,
    include: { vendor: true, campaign: { include: { templateVersion: { select: { definition: true } } } }, attachments: { select: { checks: true, reviewStatus: true } } },
  });
  const tolerance = crossCheckTolerance(user.org.settings);
  return (
    <>
      <PageHeader title="Review queue" subtitle="AI has read every attachment; items with flags need a human look." />
      <div className="mb-4 flex gap-1">{TABS.map(([k, l]) => <Link key={k} href={`/reviews?status=${k}`} className={`rounded-xl px-3 py-1.5 text-sm ${status === k ? "bg-brand-600 text-white" : "bg-white text-stone-700 hover:bg-stone-100"}`}>{l}</Link>)}</div>
      {subs.length ? (
        <div data-tour="reviews-list" className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Vendor</th><th>Survey</th><th>Period</th><th>Submitted</th><th>Flags</th><th>Status</th></tr></thead>
            <tbody>{subs.map((s) => {
              const flags = s.attachments.flatMap((a) => ((a.checks as { level: string }[] | null) ?? []).filter((c) => c.level !== "pass"));
              const crossFails = crossChecks(s.campaign.templateVersion.definition as unknown as TemplateDefinition, s.answers as Record<string, unknown>, s.answerMeta as never, tolerance).filter((c) => !c.ok).length;
              const fails = flags.filter((f) => f.level === "fail").length + crossFails;
              const warns = flags.length - flags.filter((f) => f.level === "fail").length;
              return (
                <tr key={s.id}>
                  <td><Link href={`/reviews/${s.id}`} className="font-medium hover:underline">{respondentLabel(s)}</Link></td>
                  <td>{s.campaign.name}</td><td>{s.periodKey}</td><td>{fmtDate(s.submittedAt)}</td>
                  <td>{fails || warns ? <span title={crossFails ? `${crossFails} cross-check mismatch${crossFails === 1 ? "" : "es"} (supplier vs. our systems)` : undefined} className={`badge ${fails ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{fails ? `${fails} failed` : ""}{fails && warns ? ", " : ""}{warns ? `${warns} warnings` : ""}{crossFails ? ` · ${crossFails} cross-check` : ""}</span> : <span className="text-xs text-emerald-700">{s.attachments.length ? "clean" : "no files"}</span>}</td>
                  <td><StatusBadge status={s.status} /></td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      ) : <Empty title="Nothing here">Submissions land here when vendors submit.</Empty>}
    </>
  );
}
