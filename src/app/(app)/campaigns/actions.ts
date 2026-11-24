"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { runScheduler } from "@/lib/scheduler";
import { runDataSync } from "@/lib/agents/data-agent";
import { sendEmail, templates } from "@/lib/email";

export async function createCampaign(_: unknown, form: FormData): Promise<{ error?: string }> {
  const u = await requireUser("campaigns.manage");
  const templateId = String(form.get("templateId"));
  const version = await db.templateVersion.findFirst({ where: { templateId, published: true, template: { orgId: u.orgId } }, orderBy: { version: "desc" } });
  if (!version) return { error: "Publish the template first." };
  const collector = String(form.get("collector")) === "PUBLIC" ? "PUBLIC" : "VENDORS";
  const vendorIds = form.getAll("vendorIds").map(String);
  const categories = form.getAll("categories").map(String);
  const vendors = collector === "PUBLIC" ? [] : await db.vendor.findMany({ where: { orgId: u.orgId, status: "ACTIVE", OR: [{ id: { in: vendorIds } }, ...(categories.length ? [{ category: { in: categories } }] : [])] } });
  if (collector === "VENDORS" && !vendors.length) return { error: "Pick at least one vendor (or a vendor category)." };
  const frequency = collector === "PUBLIC" ? "ONCE" : String(form.get("frequency"));
  if (!["ONCE", "MONTHLY", "QUARTERLY", "YEARLY"].includes(frequency)) return { error: "Invalid frequency" };
  const startDate = new Date(String(form.get("startDate")) + "T00:00:00Z");
  const endRaw = String(form.get("endDate") || "");
  const reminderDays = String(form.get("reminderDays") || "7,3,1").split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 0);
  const c = await db.campaign.create({
    data: {
      orgId: u.orgId, templateVersionId: version.id, name: String(form.get("name")), frequency, startDate,
      endDate: endRaw ? new Date(endRaw + "T23:59:59Z") : null, dueDays: Number(form.get("dueDays") || 14), reminderDays, createdById: u.id,
      collector, publicToken: collector === "PUBLIC" ? crypto.randomBytes(12).toString("base64url") : null,
      responseLimit: Number(form.get("responseLimit")) > 0 ? Number(form.get("responseLimit")) : null,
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
  if (!s.vendor) return;
  const t = templates.invite({ org: u.org.name, vendor: s.vendor.name, campaign: s.campaign.name, period: s.periodKey, due: s.dueDate, token: s.accessToken });
  for (const vu of s.vendor.users.filter((x) => x.active && x.role !== "VENDOR_VIEWER")) await sendEmail(u.orgId, vu.email, "invite", t.subject, t.body);
  await audit(u.orgId, u.id, "submission.invite_resent", "Submission", s.id);
  revalidatePath(`/campaigns/${s.campaignId}`);
}

/** Pull system data for every open submission in the latest period (capped to stay within request limits). */
export async function syncCampaign(form: FormData) {
  const u = await requireUser("campaigns.manage");
  const c = await db.campaign.findFirstOrThrow({ where: { id: String(form.get("id")), orgId: u.orgId } });
  const latest = await db.submission.findFirst({ where: { campaignId: c.id }, orderBy: { periodEnd: "desc" } });
  if (!latest) return;
  const subs = await db.submission.findMany({ where: { campaignId: c.id, periodKey: latest.periodKey, vendorId: { not: null } }, take: 8 });
  for (const s of subs) await runDataSync(s.id, { actorId: u.id });
  revalidatePath(`/campaigns/${c.id}`);
}
