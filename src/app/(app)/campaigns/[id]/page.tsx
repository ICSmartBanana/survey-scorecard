import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { PageHeader, StatusBadge, GradeBadge, fmtDate } from "@/components/ui";
import { respondentLabel, allQuestions, type TemplateDefinition } from "@/lib/types";
import QRCode from "qrcode";
import { setCampaignStatus, resendInvite, syncCampaign } from "../actions";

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
  const hasOrgQs = allQuestions(c.templateVersion.definition as unknown as TemplateDefinition).some((q) => q.answeredBy === "org");
  const publicUrl = c.publicToken ? `${process.env.APP_URL ?? "http://localhost:3000"}/r/${c.publicToken}` : null;
  const qr = publicUrl ? await QRCode.toString(publicUrl, { type: "svg", margin: 1, color: { dark: "#3d3a36", light: "#00000000" } }) : null;
  return (
    <>
      <PageHeader title={c.name}
        subtitle={<>{c.templateVersion.template.name} v{c.templateVersion.version} · {c.frequency.toLowerCase()} · {c.vendors.length} vendors · due {c.dueDays} days after issue · reminders {(c.reminderDays as number[]).join("/")} days before</>}
        actions={<>
          <Link href={`/campaigns/${c.id}/results`} className="btn-primary">Results &amp; export</Link>
          {manage && hasOrgQs && <form action={syncCampaign}><input type="hidden" name="id" value={c.id} /><button className="btn-secondary">⇄ Fetch system data</button></form>}
          {manage && <>
          <StatusBadge status={c.status} />
          {c.status !== "ACTIVE" && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="ACTIVE" /><button className="btn-secondary">Resume</button></form>}
          {c.status === "ACTIVE" && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="PAUSED" /><button className="btn-secondary">Pause</button></form>}
          {c.status !== "CLOSED" && <form action={setCampaignStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="CLOSED" /><button className="btn-danger">Close</button></form>}
          </>}
        </>} />
      {publicUrl && qr && (
        <section className="card mb-6 flex flex-wrap items-center gap-6 p-5">
          <div className="h-36 w-36 shrink-0 rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl">Public link</h2>
            <p className="mt-1 text-sm text-stone-500">Share by email, chat, a website button, or print the QR code. Add tracking variables like <code>?v_source=linkedin</code>.</p>
            <input readOnly value={publicUrl} className="input mt-2 font-mono text-xs" />
            <p className="mt-2 text-xs text-stone-500">{c.submissions.filter((s) => s.status === "SUBMITTED" || s.status === "APPROVED").length} completed{c.responseLimit ? ` of ${c.responseLimit} max` : ""}{c.endDate ? ` · closes ${fmtDate(c.endDate)}` : ""}</p>
          </div>
        </section>
      )}
      {c.collector === "PUBLIC" && (
        <section className="card mb-6 overflow-x-auto">
          <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Responses <span className="font-normal text-stone-500">· {c.submissions.filter((s) => ["SUBMITTED", "APPROVED"].includes(s.status)).length} completed, {c.submissions.filter((s) => !["SUBMITTED", "APPROVED"].includes(s.status)).length} in progress</span></h2>
          <table className="table">
            <thead><tr><th>Respondent</th><th>Status</th><th>Started</th><th>Submitted</th></tr></thead>
            <tbody>{[...c.submissions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 200).map((s) => (
              <tr key={s.id}><td><Link href={`/reviews/${s.id}`} className="font-medium hover:underline">{respondentLabel(s)}</Link></td><td><StatusBadge status={s.status} /></td><td>{fmtDate(s.createdAt)}</td><td>{fmtDate(s.submittedAt)}</td></tr>
            ))}{!c.submissions.length && <tr><td colSpan={4} className="text-sm text-stone-500">No responses yet — share the link above.</td></tr>}</tbody>
          </table>
        </section>
      )}
      {c.collector !== "PUBLIC" && !periods.length && <div className="card p-6 text-sm text-stone-500">No requests issued yet — the first goes out on {fmtDate(c.startDate)}.</div>}
      {c.collector !== "PUBLIC" && periods.map((p) => {
        const subs = c.submissions.filter((s) => s.periodKey === p);
        return (
          <section key={p} className="card mb-6 overflow-x-auto">
            <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Period {p} <span className="font-normal text-stone-500">· {subs.filter((s) => ["SUBMITTED", "APPROVED"].includes(s.status)).length}/{subs.length} responded</span></h2>
            <table className="table">
              <thead><tr><th>Vendor</th><th>Status</th><th>Due</th><th>Submitted</th><th>Score</th><th /></tr></thead>
              <tbody>{subs.map((s) => (
                <tr key={s.id}>
                  <td><Link href={`/reviews/${s.id}`} className="font-medium hover:underline">{respondentLabel(s)}</Link></td>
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
