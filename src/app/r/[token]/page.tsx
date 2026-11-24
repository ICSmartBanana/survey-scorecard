import { notFound, redirect } from "next/navigation";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { brandStyle, parseBranding } from "@/lib/brand";
import { BrandLogo } from "@/components/brand";

async function openFor(token: string) {
  const c = await db.campaign.findUnique({ where: { publicToken: token }, include: { org: true, templateVersion: { include: { template: true } } } });
  if (!c || c.collector !== "PUBLIC") return null;
  const closedReason =
    c.status !== "ACTIVE" ? "This survey is closed." :
    c.endDate && c.endDate < new Date() ? "This survey has closed." :
    c.startDate > new Date() ? "This survey hasn't opened yet." :
    c.responseLimit && (await db.submission.count({ where: { campaignId: c.id, status: { in: ["SUBMITTED", "APPROVED"] } } })) >= c.responseLimit ? "This survey has reached its response limit." : null;
  return { c, closedReason };
}

/** Public web-link collector: anyone with the link can respond (anonymously or with name/email). */
export default async function PublicSurvey({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const o = await openFor(token);
  if (!o) notFound();
  const { c, closedReason } = o;
  const branding = parseBranding(c.org.branding);

  async function start(form: FormData) {
    "use server";
    const again = await openFor(token);
    if (!again || again.closedReason) redirect(`/r/${token}`);
    const vars = Object.fromEntries([...form.entries()].filter(([k]) => k.startsWith("v_")).map(([k, v]) => [k.slice(2), String(v)]));
    const now = new Date();
    const sub = await db.submission.create({
      data: {
        orgId: again.c.orgId, campaignId: again.c.id, vendorId: null, periodKey: `PUB-${crypto.randomBytes(6).toString("hex")}`,
        periodStart: now, periodEnd: now, dueDate: again.c.endDate ?? new Date(now.getTime() + 365 * 86400000),
        accessToken: crypto.randomBytes(24).toString("base64url"), answers: {}, answerMeta: {}, remindersSent: [],
        respondent: { name: String(form.get("name") ?? "").trim() || null, email: String(form.get("email") ?? "").trim() || null, vars },
      },
    });
    redirect(`/s/${sub.accessToken}`);
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6" style={brandStyle(branding)}>
      <div className="card w-full max-w-lg p-6">
        <BrandLogo branding={branding} orgName={c.org.name} className="mb-3 h-12" />
        <div className="text-xs font-bold uppercase tracking-wide text-stone-500">{c.org.name}</div>
        <h1 className="mt-1 text-4xl leading-tight">{c.name}</h1>
        {c.templateVersion.template.description && <p className="mt-2 text-sm text-stone-600">{c.templateVersion.template.description}</p>}
        {closedReason ? <p className="mt-6 rounded-xl bg-butter p-3 text-sm">{closedReason}</p> : (
          <form action={start} className="mt-6 space-y-3">
            {Object.entries(sp).filter(([k]) => k.startsWith("v_")).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label">Your name (optional)</label><input name="name" className="input" /></div>
              <div><label className="label">Email (optional)</label><input name="email" type="email" className="input" /></div>
            </div>
            <button className="btn-primary w-full">Start the survey</button>
            <p className="text-center text-xs text-stone-400">Leave both blank to respond anonymously.</p>
          </form>
        )}
      </div>
    </main>
  );
}
