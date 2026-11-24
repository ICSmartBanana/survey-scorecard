/**
 * Demo data: org "acme" with staff, 4 vendors (each with vendor users), a quarterly ESG survey
 * running since Oct 2024 with ~2 years of approved, scored history and real PDF bills.
 *
 *   npm run seed          sign in at /login?org=acme
 */
import crypto from "node:crypto";
import { db } from "../src/lib/db";
import { seedStarterFramework } from "../src/lib/starter";
import { runScheduler } from "../src/lib/scheduler";
import { scoreSubmission } from "../src/lib/score-service";
import { putObject } from "../src/lib/storage";
import { processAttachment } from "../src/lib/agents/pipeline";
import { makePdf, billLines } from "./pdf";
import bcrypt from "bcryptjs";

const PASSWORD = "demo-password-123";

async function main() {
  const existing = await db.organization.findUnique({ where: { slug: "acme" } });
  if (existing) await db.organization.delete({ where: { id: existing.id } });
  const org = await db.organization.create({ data: { name: "Acme Manufacturing", slug: "acme" } });
  const hash = await bcrypt.hash(PASSWORD, 10);
  const staff = [
    ["owner@acme.test", "Priya Raman", "OWNER", "Sustainability"], ["admin@acme.test", "Daniel Okafor", "ADMIN", "IT"],
    ["buyer@acme.test", "Mei Lin", "MANAGER", "Procurement"], ["reviewer@acme.test", "Arjun Mehta", "REVIEWER", "Sustainability"],
    ["cfo@acme.test", "Sara Lindqvist", "VIEWER", "Finance"],
  ];
  for (const [email, name, role, department] of staff) await db.user.create({ data: { orgId: org.id, email, name, role, department, passwordHash: hash } });
  const owner = await db.user.findFirstOrThrow({ where: { orgId: org.id, role: "OWNER" } });
  const template = await seedStarterFramework(org.id);
  const version = await db.templateVersion.findFirstOrThrow({ where: { templateId: template.id } });

  const vendorDefs = [
    { name: "Northwind Castings", category: "Metals", country: "IN", base: 14000, renew: 0.18, emp: 140, otd: 95, ppm: 320, certs: ["iso14001", "iso9001"], trend: -0.02 },
    { name: "Zenith Plastics", category: "Polymers", country: "IN", base: 22000, renew: 0.05, emp: 210, otd: 88, ppm: 900, certs: ["iso9001"], trend: 0.03 },
    { name: "Kaveri Logistics", category: "Logistics", country: "IN", base: 6000, renew: 0.4, emp: 80, otd: 97, ppm: 60, certs: ["iso14001", "iso45001", "iso9001"], trend: -0.04 },
    { name: "Bluepeak Electronics", category: "Electronics", country: "VN", base: 31000, renew: 0.25, emp: 400, otd: 92, ppm: 210, certs: ["iso14001", "iso45001"], trend: 0.0 },
  ];
  const vendors = [];
  for (const v of vendorDefs) {
    const vendor = await db.vendor.create({ data: { orgId: org.id, name: v.name, category: v.category, country: v.country, tags: [] } });
    const slug = v.name.split(" ")[0].toLowerCase();
    await db.user.create({ data: { orgId: org.id, vendorId: vendor.id, email: `admin@${slug}.test`, name: `${v.name.split(" ")[0]} Admin`, role: "VENDOR_ADMIN", passwordHash: hash } });
    await db.user.create({ data: { orgId: org.id, vendorId: vendor.id, email: `data@${slug}.test`, name: `${v.name.split(" ")[0]} Analyst`, role: "VENDOR_CONTRIBUTOR", passwordHash: hash } });
    vendors.push({ vendor, ...v });
  }

  const campaign = await db.campaign.create({
    data: { orgId: org.id, templateVersionId: version.id, name: "Quarterly supplier ESG & performance", frequency: "QUARTERLY", startDate: new Date("2024-10-01T00:00:00Z"), dueDays: 21, reminderDays: [7, 3, 1], createdById: owner.id, vendors: { create: vendors.map((v) => ({ vendorId: v.vendor.id })) } },
  });
  // Issue all periods as if the scheduler had been running since Oct 2024
  await runScheduler(new Date());
  const subs = await db.submission.findMany({ where: { campaignId: campaign.id }, orderBy: { periodEnd: "asc" }, include: { vendor: true } });
  const periods = [...new Set(subs.map((s) => s.periodKey))];
  const latest = periods.at(-1)!;

  let rnd = 7;
  const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  for (const s of subs) {
    const v = vendors.find((x) => x.vendor.id === s.vendorId)!;
    const i = periods.indexOf(s.periodKey);
    const kwh = Math.round(v.base * 3 * (1 + v.trend * i) * (0.93 + rand() * 0.14));
    const renewable = Math.round(kwh * Math.min(0.9, v.renew + i * 0.015));
    const answers: Record<string, unknown> = {
      electricity_kwh: kwh, renewable_kwh: renewable, substation: "Peenya 66kV", diesel_litres: Math.round(800 + rand() * 600),
      employees: v.emp, lost_time_injuries: rand() < 0.25 ? 1 : 0, training_hours: Math.round(v.emp * (5 + rand() * 6)), has_hs_policy: "yes",
      certifications: v.certs, code_of_conduct: true, on_time_pct: Math.min(100, +(v.otd + (rand() - 0.5) * 4).toFixed(1)), defect_ppm: Math.round(v.ppm * (0.8 + rand() * 0.4)),
    };
    const isLatest = s.periodKey === latest;
    if (isLatest && (v.name === "Zenith Plastics" || v.name === "Bluepeak Electronics")) continue; // still open
    const periodEnd = s.periodEnd.toISOString().slice(0, 10);
    const pdf = makePdf(billLines({ account: v.name + " Pvt Ltd", periodEnd, kwh, renewable, substation: "Peenya 66kV", amount: Math.round(kwh * 7.9 * 100) / 100 }));
    const { storagePath, sha256 } = await putObject(org.id, `electricity-bill-${s.periodKey}.pdf`, pdf);
    const att = await db.attachment.create({ data: { submissionId: s.id, questionKey: "electricity_bill", filename: `electricity-bill-${s.periodKey}.pdf`, mimeType: "application/pdf", size: pdf.length, sha256, storagePath } });
    answers.electricity_bill = [att.id];
    await db.submission.update({ where: { id: s.id }, data: { answers: answers as never, answerMeta: {}, status: isLatest ? "SUBMITTED" : "APPROVED", submittedAt: new Date(s.dueDate.getTime() - 5 * 86400000), reviewedAt: isLatest ? null : s.dueDate, reviewedById: isLatest ? null : owner.id } });
    if (isLatest) await processAttachment(att.id); // run the agents on the newest bills so the review queue shows real extraction
    else await db.attachment.update({ where: { id: att.id }, data: { status: "EXTRACTED", agent: "pdf", summary: `Electricity bill for ${v.name}, period ending ${periodEnd}: ${kwh} kWh.`, reviewStatus: "ACCEPTED", checks: [] } });
    if (!isLatest) await scoreSubmission(s.id);
  }
  // One deliberately suspicious upload: Zenith re-uses Kaveri's bill
  const zenithOpen = subs.find((s) => s.periodKey === latest && s.vendor.name === "Zenith Plastics")!;
  const kaveriAtt = await db.attachment.findFirstOrThrow({ where: { submission: { periodKey: latest, vendor: { name: "Kaveri Logistics" } } } });
  const dup = await db.attachment.create({ data: { submissionId: zenithOpen.id, questionKey: "electricity_bill", filename: "bill.pdf", mimeType: "application/pdf", size: kaveriAtt.size, sha256: kaveriAtt.sha256, storagePath: kaveriAtt.storagePath } });
  await db.submission.update({ where: { id: zenithOpen.id }, data: { answers: { electricity_bill: [dup.id], employees: 210 } as never, status: "IN_PROGRESS" } });
  await processAttachment(dup.id);

  // Clear the back-filled invite/overdue noise, then let the scheduler produce today's real reminders.
  await db.emailLog.deleteMany({ where: { orgId: org.id } });
  await runScheduler(new Date());

  console.log(`Seeded org "acme" with ${subs.length} submissions across ${periods.length} quarters (${periods[0]} … ${latest}).`);
  console.log(`Sign in at /login?org=acme as owner@acme.test (or reviewer@, buyer@, cfo@, admin@northwind.test, data@zenith.test) — password: ${PASSWORD}`);
  console.log(`Open survey links: ${subs.filter((s) => s.periodKey === latest).map((s) => `/s/${s.accessToken}`).slice(0, 2).join("  ")}`);
  void crypto;
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
