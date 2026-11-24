import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { respondentLabel } from "@/lib/types";
import { PageHeader, StatusBadge, fmtDate, Empty } from "@/components/ui";

const TABS = [["SUBMITTED", "To review"], ["CHANGES_REQUESTED", "Changes requested"], ["APPROVED", "Approved"], ["ALL", "All"]] as const;

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireUser("submissions.review");
  const status = (await searchParams).status ?? "SUBMITTED";
  const subs = await db.submission.findMany({
    where: { orgId: user.orgId, campaign: { collector: "VENDORS" }, ...(status === "ALL" ? {} : { status }) },
    orderBy: [{ submittedAt: "desc" }, { updatedAt: "desc" }], take: 200,
    include: { vendor: true, campaign: true, attachments: { select: { checks: true, reviewStatus: true } } },
  });
  return (
    <>
      <PageHeader title="Review queue" subtitle="AI has read every attachment; items with flags need a human look." />
      <div className="mb-4 flex gap-1">{TABS.map(([k, l]) => <Link key={k} href={`/reviews?status=${k}`} className={`rounded-xl px-3 py-1.5 text-sm ${status === k ? "bg-brand-600 text-white" : "bg-white text-stone-700 hover:bg-stone-100"}`}>{l}</Link>)}</div>
      {subs.length ? (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Vendor</th><th>Survey</th><th>Period</th><th>Submitted</th><th>Document flags</th><th>Status</th></tr></thead>
            <tbody>{subs.map((s) => {
              const flags = s.attachments.flatMap((a) => ((a.checks as { level: string }[] | null) ?? []).filter((c) => c.level !== "pass"));
              const fails = flags.filter((f) => f.level === "fail").length;
              return (
                <tr key={s.id}>
                  <td><Link href={`/reviews/${s.id}`} className="font-medium hover:underline">{respondentLabel(s)}</Link></td>
                  <td>{s.campaign.name}</td><td>{s.periodKey}</td><td>{fmtDate(s.submittedAt)}</td>
                  <td>{flags.length ? <span className={`badge ${fails ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{fails ? `${fails} failed` : ""}{fails && flags.length - fails ? ", " : ""}{flags.length - fails ? `${flags.length - fails} warnings` : ""}</span> : <span className="text-xs text-emerald-700">{s.attachments.length ? "clean" : "no files"}</span>}</td>
                  <td><StatusBadge status={s.status} /></td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      ) : <Empty title="Nothing here">Submissions land here when vendors submit.</Empty>}
    </>
  );
}
