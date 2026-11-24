import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { PageHeader, StatusBadge, GradeBadge, fmtDate } from "@/components/ui";
import { setCampaignStatus, resendInvite } from "../actions";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const c = await db.campaign.findFirst({
    where: { id: (await params).id, orgId: user.orgId },
    include: { templateVersion: { include: { template: true } }, vendors: { include: { vendor: true } }, submissions: { orderBy: [{ periodEnd: "desc" }, { vendor: { name: "asc" } }], include: { vendor: true, score: true } } },
  });
  if (!c) notFound();
  const manage = can(user.role, "campaigns.manage");
  const periods = [...new Set(c.submissions.map((s) => s.periodKey))];
  const now = new Date();
  return (
    <>
      <PageHeader title={c.name}
        subtitle={<>{c.templateVersion.template.name} v{c.templateVersion.version} · {c.frequency.toLowerCase()} · {c.vendors.length} vendors · due {c.dueDays} days after issue · reminders {(c.reminderDays as number[]).join("/")} days before</>}
        actions={manage && <>
          <StatusBadge status={c.status} />
          {c.status !== "ACTIVE" && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="ACTIVE" /><button className="btn-secondary">Resume</button></form>}
          {c.status === "ACTIVE" && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="PAUSED" /><button className="btn-secondary">Pause</button></form>}
          {c.status !== "CLOSED" && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="CLOSED" /><button className="btn-danger">Close</button></form>}
        </>} />
      {!periods.length && <div className="card p-6 text-sm text-zinc-500">No requests issued yet — the first goes out on {fmtDate(c.startDate)}.</div>}
      {periods.map((p) => {
        const subs = c.submissions.filter((s) => s.periodKey === p);
        return (
          <section key={p} className="card mb-6 overflow-x-auto">
            <h2 className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold">Period {p} <span className="font-normal text-zinc-500">· {subs.filter((s) => ["SUBMITTED", "APPROVED"].includes(s.status)).length}/{subs.length} responded</span></h2>
            <table className="table">
              <thead><tr><th>Vendor</th><th>Status</th><th>Due</th><th>Submitted</th><th>Score</th><th /></tr></thead>
              <tbody>{subs.map((s) => (
                <tr key={s.id}>
                  <td><Link href={`/reviews/${s.id}`} className="font-medium hover:underline">{s.vendor.name}</Link></td>
                  <td><StatusBadge status={s.status} />{s.dueDate < now && ["PENDING", "IN_PROGRESS", "CHANGES_REQUESTED"].includes(s.status) && <span className="ml-1 text-xs font-medium text-red-700">overdue</span>}</td>
                  <td>{fmtDate(s.dueDate)}</td><td>{fmtDate(s.submittedAt)}</td>
                  <td>{s.score ? <GradeBadge grade={s.score.grade} score={s.score.total} /> : "—"}</td>
                  <td className="text-right">{manage && ["PENDING", "IN_PROGRESS", "CHANGES_REQUESTED"].includes(s.status) && <form action={resendInvite}><input type="hidden" name="submissionId" value={s.id} /><button className="btn-secondary btn-sm">Resend invite</button></form>}</td>
                </tr>))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}
