import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, StatusBadge } from "@/components/ui";

export default async function Outbox() {
  const u = await requireUser("audit.view");
  const emails = await db.emailLog.findMany({ where: { orgId: u.orgId }, orderBy: { createdAt: "desc" }, take: 100 });
  return (
    <>
      <PageHeader title="Email outbox" subtitle={[
        process.env.RESEND_API_KEY ? "Emails are delivered via Resend." : process.env.SMTP_URL ? "Emails are delivered over SMTP." : "No email provider is configured, so emails are recorded here instead of sent (set RESEND_API_KEY or SMTP_URL).",
        process.env.EMAIL_REDIRECT_TO ? `Test mode: every email is redirected to ${process.env.EMAIL_REDIRECT_TO}.` : "",
      ].join(" ")} />
      <div className="space-y-2">{emails.map((e) => (
        <details key={e.id} className="card p-3">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm"><span><b>{e.subject}</b> <span className="text-stone-500">→ {e.to}</span></span><span className="flex items-center gap-2 text-xs text-stone-500">{e.kind} · {e.createdAt.toISOString().slice(0, 16).replace("T", " ")} <StatusBadge status={e.status} /></span></summary>
          {e.error && <p className="mt-2 text-xs text-stone-500">{e.error}</p>}
          <pre className="mt-2 whitespace-pre-wrap text-xs text-stone-700">{e.body}</pre>
        </details>))}
        {!emails.length && <p className="text-sm text-stone-500">No emails yet.</p>}
      </div>
    </>
  );
}
