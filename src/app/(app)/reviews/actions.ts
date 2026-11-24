"use server";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { scoreSubmission } from "@/lib/score-service";
import { sendEmail, templates } from "@/lib/email";
import { processAttachment } from "@/lib/agents/pipeline";
import { runDataSync } from "@/lib/agents/data-agent";
import { fireInBackground } from "@/lib/webhooks";
import { allQuestions, type TemplateDefinition } from "@/lib/types";

async function load(id: string) {
  const u = await requireUser("submissions.review");
  const s = await db.submission.findFirstOrThrow({ where: { id, orgId: u.orgId }, include: { campaign: { include: { templateVersion: true } }, vendor: { include: { users: true } } } });
  return { u, s };
}
const hookData = (s: { id: string; campaignId: string; periodKey: string; campaign: { name: string }; vendor: { id: string; name: string; code: string | null } | null }) => ({
  submissionId: s.id, campaignId: s.campaignId, campaignName: s.campaign.name, periodKey: s.periodKey,
  vendor: s.vendor ? { id: s.vendor.id, name: s.vendor.name, code: s.vendor.code } : null,
});
const vendorEmails = (users: { email: string; active: boolean; role: string }[]) => users.filter((x) => x.active && x.role !== "VENDOR_VIEWER").map((x) => x.email);

export async function approve(form: FormData) {
  const { u, s } = await load(String(form.get("id")));
  await db.submission.update({ where: { id: s.id }, data: { status: "APPROVED", reviewedAt: new Date(), reviewedById: u.id, reviewNote: String(form.get("note") || "") || null } });
  await scoreSubmission(s.id);
  await audit(u.orgId, u.id, "submission.approved", "Submission", s.id);
  fireInBackground(u.orgId, "submission.approved", { ...hookData(s), reviewedBy: u.email });
  const t = templates.approved({ org: u.org.name, campaign: s.campaign.name, period: s.periodKey });
  for (const e of vendorEmails(s.vendor?.users ?? [])) await sendEmail(u.orgId, e, "approved", t.subject, t.body);
  revalidatePath(`/reviews/${s.id}`);
}

export async function requestChanges(form: FormData) {
  const { u, s } = await load(String(form.get("id")));
  const note = String(form.get("note") || "").trim() || "Please review and update your submission.";
  await db.submission.update({ where: { id: s.id }, data: { status: "CHANGES_REQUESTED", reviewedAt: new Date(), reviewedById: u.id, reviewNote: note } });
  await audit(u.orgId, u.id, "submission.changes_requested", "Submission", s.id, { note });
  fireInBackground(u.orgId, "submission.changes_requested", { ...hookData(s), note, reviewedBy: u.email });
  const t = templates.changesRequested({ org: u.org.name, campaign: s.campaign.name, period: s.periodKey, note, token: s.accessToken });
  for (const e of vendorEmails(s.vendor?.users ?? [])) await sendEmail(u.orgId, e, "changes_requested", t.subject, t.body);
  revalidatePath(`/reviews/${s.id}`);
}

/** Reviewer correction: recorded in history with source "reviewer"; re-scores if already approved. */
export async function editAnswer(form: FormData) {
  const { u, s } = await load(String(form.get("id")));
  const key = String(form.get("key"));
  const q = allQuestions(s.campaign.templateVersion.definition as unknown as TemplateDefinition).find((x) => x.key === key);
  if (!q || q.type === "file" || q.type === "computed") return;
  const raw = String(form.get("value") ?? "");
  let value: unknown = raw;
  if (q.type === "number" || q.type === "rating") value = raw === "" ? null : Number(raw);
  else if (q.type === "boolean") value = raw === "true";
  else if (q.type === "checkbox" || q.type === "daterange") { try { value = JSON.parse(raw); } catch { return; } }
  const answers = { ...(s.answers as Record<string, unknown>) };
  const meta = { ...(s.answerMeta as Record<string, unknown>) };
  await db.answerChange.create({ data: { submissionId: s.id, questionKey: key, oldValue: (answers[key] ?? null) as Prisma.InputJsonValue, newValue: (value ?? null) as Prisma.InputJsonValue, source: "reviewer", actorId: u.id } });
  answers[key] = value;
  meta[key] = { source: "reviewer" };
  await db.submission.update({ where: { id: s.id }, data: { answers: answers as Prisma.InputJsonValue, answerMeta: meta as Prisma.InputJsonValue } });
  if (s.status === "APPROVED") await scoreSubmission(s.id);
  revalidatePath(`/reviews/${s.id}`);
}

export async function reviewAttachment(form: FormData) {
  const u = await requireUser("submissions.review");
  const id = String(form.get("attachmentId"));
  const status = String(form.get("status")) === "REJECTED" ? "REJECTED" : "ACCEPTED";
  const att = await db.attachment.findFirstOrThrow({ where: { id, submission: { orgId: u.orgId } } });
  await db.attachment.update({ where: { id }, data: { reviewStatus: status } });
  await audit(u.orgId, u.id, `attachment.${status.toLowerCase()}`, "Attachment", id);
  revalidatePath(`/reviews/${att.submissionId}`);
}

export async function reprocessAttachment(form: FormData) {
  const u = await requireUser("submissions.review");
  const att = await db.attachment.findFirstOrThrow({ where: { id: String(form.get("attachmentId")), submission: { orgId: u.orgId } } });
  await processAttachment(att.id);
  revalidatePath(`/reviews/${att.submissionId}`);
}

export async function rescore(form: FormData) {
  const { u, s } = await load(String(form.get("id")));
  await scoreSubmission(s.id);
  await audit(u.orgId, u.id, "submission.rescored", "Submission", s.id);
  revalidatePath(`/reviews/${s.id}`);
}

export async function syncFromSystems(form: FormData) {
  const { u, s } = await load(String(form.get("id")));
  await runDataSync(s.id, { actorId: u.id, includeVendorQuestions: form.get("includeVendor") === "on" });
  if (s.status === "APPROVED") await scoreSubmission(s.id);
  revalidatePath(`/reviews/${s.id}`);
}
