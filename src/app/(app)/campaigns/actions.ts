"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { runScheduler } from "@/lib/scheduler";
import { sendEmail, templates } from "@/lib/email";

export async function createCampaign(_: unknown, form: FormData): Promise<{ error?: string }> {
  const u = await requireUser("campaigns.manage");
  const templateId = String(form.get("templateId"));
  const version = await db.templateVersion.findFirst({ where: { templateId, published: true, template: { orgId: u.orgId } }, orderBy: { version: "desc" } });
  if (!version) return { error: "Publish the template first." };
  const vendorIds = form.getAll("vendorIds").map(String);
  const categories = form.getAll("categories").map(String);
  const vendors = await db.vendor.findMany({ where: { orgId: u.orgId, status: "ACTIVE", OR: [{ id: { in: vendorIds } }, ...(categories.length ? [{ category: { in: categories } }] : [])] } });
  if (!vendors.length) return { error: "Pick at least one vendor (or a vendor category)." };
  const frequency = String(form.get("frequency"));
  if (!["ONCE", "MONTHLY", "QUARTERLY", "YEARLY"].includes(frequency)) return { error: "Invalid frequency" };
  const startDate = new Date(String(form.get("startDate")) + "T00:00:00Z");
  const endRaw = String(form.get("endDate") || "");
  const reminderDays = String(form.get("reminderDays") || "7,3,1").split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 0);
  const c = await db.campaign.create({
    data: {
      orgId: u.orgId, templateVersionId: version.id, name: String(form.get("name")), frequency, startDate,
      endDate: endRaw ? new Date(endRaw + "T23:59:59Z") : null, dueDays: Number(form.get("dueDays") || 14), reminderDays, createdById: u.id,
      vendors: { create: vendors.map((v) => ({ vendorId: v.id })) },
    },
  });
  await audit(u.orgId, u.id, "campaign.created", "Campaign", c.id, { vendors: vendors.length, frequency });
  await runScheduler(); // issue anything already due right away
  redirect(`/campaigns/${c.id}`);
}

export async function setCampaignStatus(form: FormData) {
  const u = await requireUser("campaigns.manage");
  const id = String(form.get("id"));
  const status = String(form.get("status"));
  if (!["ACTIVE", "PAUSED", "CLOSED"].includes(status)) return;
  await db.campaign.updateMany({ where: { id, orgId: u.orgId }, data: { status } });
  await audit(u.orgId, u.id, "campaign.status", "Campaign", id, { status });
  revalidatePath(`/campaigns/${id}`);
}

export async function runNow() {
  await requireUser("campaigns.manage");
  await runScheduler();
  revalidatePath("/campaigns");
}

export async function resendInvite(form: FormData) {
  const u = await requireUser("campaigns.manage");
  const s = await db.submission.findFirstOrThrow({ where: { id: String(form.get("submissionId")), orgId: u.orgId }, include: { vendor: { include: { users: true } }, campaign: true } });
  const t = templates.invite({ org: u.org.name, vendor: s.vendor.name, campaign: s.campaign.name, period: s.periodKey, due: s.dueDate, token: s.accessToken });
  for (const vu of s.vendor.users.filter((x) => x.active && x.role !== "VENDOR_VIEWER")) await sendEmail(u.orgId, vu.email, "invite", t.subject, t.body);
  await audit(u.orgId, u.id, "submission.invite_resent", "Submission", s.id);
  revalidatePath(`/campaigns/${s.campaignId}`);
}
