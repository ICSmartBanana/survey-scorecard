import crypto from "node:crypto";
import { db } from "./db";
import { sendEmail, templates } from "./email";
import { addDays, duePeriods, type Frequency } from "./periods";
import { deleteObject } from "./storage";

const OPEN = ["PENDING", "IN_PROGRESS", "CHANGES_REQUESTED"];

async function vendorRecipients(vendorId: string) {
  const users = await db.user.findMany({ where: { vendorId, active: true, role: { in: ["VENDOR_ADMIN", "VENDOR_CONTRIBUTOR"] } } });
  return users.map((u) => u.email);
}

/**
 * Idempotent: safe to call every few minutes. Issues due survey requests, sends reminders
 * and overdue notices, then enforces data retention.
 */
export async function runScheduler(now = new Date()) {
  const stats = { issued: 0, reminders: 0, overdue: 0, purged: 0 };
  const campaigns = await db.campaign.findMany({ where: { status: "ACTIVE", collector: "VENDORS" }, include: { org: true, vendors: { include: { vendor: true } } } });

  for (const c of campaigns) {
    const cutoff = retentionCutoff(c.org.retentionMonths, now);
    // Never (re)issue periods that retention would purge — otherwise they'd be recreated every run.
    const periods = duePeriods(c.frequency as Frequency, c.startDate, c.endDate, now).filter((p) => p.end >= cutoff);
    for (const p of periods) {
      for (const { vendor } of c.vendors) {
        if (vendor.status !== "ACTIVE") continue;
        const exists = await db.submission.findUnique({ where: { campaignId_vendorId_periodKey: { campaignId: c.id, vendorId: vendor.id, periodKey: p.key } } });
        if (exists) continue;
        const due = addDays(p.issueDate, c.dueDays);
        const sub = await db.submission.create({
          data: {
            orgId: c.orgId, campaignId: c.id, vendorId: vendor.id, periodKey: p.key, periodStart: p.start, periodEnd: p.end,
            dueDate: due, accessToken: crypto.randomBytes(24).toString("base64url"), answers: {}, answerMeta: {}, remindersSent: [],
          },
        });
        stats.issued++;
        const t = templates.invite({ org: c.org.name, vendor: vendor.name, campaign: c.name, period: p.label, due, token: sub.accessToken });
        for (const to of await vendorRecipients(vendor.id)) await sendEmail(c.orgId, to, "invite", t.subject, t.body);
      }
    }
  }

  // Reminders and overdue notices
  const open = await db.submission.findMany({ where: { status: { in: OPEN }, vendorId: { not: null }, campaign: { status: "ACTIVE", collector: "VENDORS" } }, include: { campaign: { include: { org: true } }, vendor: true } });
  for (const s of open) {
    const sent = new Set((s.remindersSent as string[]) ?? []);
    if (!s.vendorId) continue; // public-link responses get no reminders
    const recips = await vendorRecipients(s.vendorId);
    const msLeft = s.dueDate.getTime() - now.getTime();
    const label = s.periodKey;
    if (msLeft < 0) {
      if (!sent.has("overdue")) {
        const t = templates.overdue({ org: s.campaign.org.name, campaign: s.campaign.name, period: label, due: s.dueDate, token: s.accessToken });
        for (const to of recips) await sendEmail(s.orgId, to, "overdue", t.subject, t.body);
        sent.add("overdue");
        stats.overdue++;
      }
    } else {
      const daysLeft = Math.ceil(msLeft / 86400000);
      const offsets = ((s.campaign.reminderDays as number[]) ?? []).filter((d) => daysLeft <= d && !sent.has(`d${d}`));
      if (offsets.length) {
        const t = templates.reminder({ org: s.campaign.org.name, campaign: s.campaign.name, period: label, due: s.dueDate, token: s.accessToken, daysLeft });
        for (const to of recips) await sendEmail(s.orgId, to, "reminder", t.subject, t.body);
        offsets.forEach((d) => sent.add(`d${d}`)); // one email even if several thresholds were crossed at once
        stats.reminders++;
      }
    }
    await db.submission.update({ where: { id: s.id }, data: { remindersSent: [...sent] } });
  }

  // Auto-fill "answered by our systems" questions for newly issued requests (a few per run to bound runtime).
  const { runDataSync } = await import("./agents/data-agent");
  const fresh = await db.submission.findMany({ where: { vendorId: { not: null }, status: { in: OPEN }, createdAt: { gte: new Date(now.getTime() - 30 * 86400000) }, campaign: { status: "ACTIVE" } }, include: { campaign: { include: { templateVersion: true } } }, take: 50, orderBy: { createdAt: "desc" } });
  let synced = 0;
  for (const s of fresh) {
    if (synced >= 4) break;
    if ((s.answerMeta as Record<string, unknown>).__syncedAt) continue;
    const def = s.campaign.templateVersion.definition as unknown as { sections: { questions: { answeredBy?: string }[] }[] };
    if (!def.sections.some((x) => x.questions.some((q) => q.answeredBy === "org"))) continue;
    if (!(await db.connector.count({ where: { orgId: s.orgId, status: "ACTIVE" } }))) continue;
    try { await runDataSync(s.id); synced++; } catch (e) { console.error("auto-sync failed", s.id, e); }
  }
  (stats as Record<string, number>).synced = synced;

  stats.purged = await enforceRetention(now);
  return stats;
}

export function retentionCutoff(retentionMonths: number, now: Date) {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - Math.max(24, retentionMonths));
  return cutoff;
}

/** Deletes data older than each org's retention window. The window can never be under 24 months. */
export async function enforceRetention(now = new Date()) {
  let purged = 0;
  for (const org of await db.organization.findMany()) {
    const cutoff = retentionCutoff(org.retentionMonths, now);
    const files = await db.attachment.findMany({ where: { submission: { orgId: org.id, periodEnd: { lt: cutoff } } }, select: { storagePath: true } });
    for (const f of files) await deleteObject(f.storagePath);
    const r = await db.submission.deleteMany({ where: { orgId: org.id, periodEnd: { lt: cutoff } } });
    await db.emailLog.deleteMany({ where: { orgId: org.id, createdAt: { lt: cutoff } } });
    purged += r.count;
  }
  return purged;
}
