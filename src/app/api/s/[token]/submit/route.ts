import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessByToken } from "@/lib/survey-access";
import { validateAnswers } from "@/lib/validate-template";
import { sendEmail, templates } from "@/lib/email";
import { audit } from "@/lib/audit";
import { fireInBackground } from "@/lib/webhooks";
import { respondentLabel, type TemplateDefinition } from "@/lib/types";

export async function POST(_: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const a = await accessByToken((await ctx.params).token);
  if (!a) return NextResponse.json({ error: "Survey not found" }, { status: 404 });
  if (!a.canSubmit) return NextResponse.json({ error: "You don't have permission to submit this survey" }, { status: 403 });
  if (a.sub.attachments.some((x) => x.status === "UPLOADED" || x.status === "PROCESSING")) return NextResponse.json({ error: "Documents are still being read — try again in a moment." }, { status: 409 });
  const def = a.sub.campaign.templateVersion.definition as unknown as TemplateDefinition;
  const counts: Record<string, number> = {};
  a.sub.attachments.forEach((x) => { counts[x.questionKey] = (counts[x.questionKey] ?? 0) + 1; });
  const errors = validateAnswers(def, a.sub.answers as Record<string, unknown>, counts);
  if (Object.keys(errors).length) return NextResponse.json({ error: "Please fix the highlighted questions.", errors }, { status: 422 });
  const submittedAt = new Date();
  await db.submission.update({ where: { id: a.sub.id }, data: { status: "SUBMITTED", submittedAt } });
  await audit(a.sub.orgId, a.actorId, "submission.submitted", "Submission", a.sub.id);
  fireInBackground(a.sub.orgId, "submission.submitted", {
    submissionId: a.sub.id, campaignId: a.sub.campaignId, campaignName: a.sub.campaign.name, periodKey: a.sub.periodKey,
    vendor: a.sub.vendor ? { id: a.sub.vendor.id, name: a.sub.vendor.name, code: a.sub.vendor.code } : null,
    respondent: a.sub.vendor ? null : respondentLabel(a.sub), submittedAt: submittedAt.toISOString(),
  });
  const reviewers = await db.user.findMany({ where: { orgId: a.sub.orgId, active: true, vendorId: null, role: { in: ["OWNER", "ADMIN", "MANAGER", "REVIEWER"] } } });
  const t = templates.submitted({ vendor: respondentLabel(a.sub), campaign: a.sub.campaign.name, period: a.sub.periodKey, id: a.sub.id });
  for (const r of reviewers) await sendEmail(a.sub.orgId, r.email, "submitted", t.subject, t.body);
  return NextResponse.json({ ok: true });
}
