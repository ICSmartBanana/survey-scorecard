import Papa from "papaparse";
import crypto from "node:crypto";
import { db } from "./db";
import { hashPassword } from "./auth";
import { sendEmail, templates } from "./email";
import { audit } from "./audit";
import { INTERNAL_ROLES, VENDOR_ROLES } from "./types";

export interface ImportReport { created: number; updated: number; errors: { row: number; message: string }[] }

/**
 * Bulk-import users from CSV with columns: email, name, role, department, vendor (optional).
 * Rows with a `vendor` column become vendor users of that vendor (created if missing).
 * Existing users are updated (role/department/name), never duplicated.
 */
export async function importUsersCsv(orgId: string, actorId: string, csv: string, sendInvites: boolean): Promise<ImportReport> {
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
  const { data } = Papa.parse<Record<string, string>>(csv.trim(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase() });
  const report: ImportReport = { created: 0, updated: 0, errors: [] };
  for (const [i, row] of data.entries()) {
    const email = (row.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { report.errors.push({ row: i + 2, message: `Invalid email "${row.email ?? ""}"` }); continue; }
    const vendorName = row.vendor?.trim();
    let role = (row.role ?? "").trim().toUpperCase().replace(/\s+/g, "_");
    let vendorId: string | null = null;
    if (vendorName) {
      if (!role.startsWith("VENDOR_")) role = role ? `VENDOR_${role}` : "VENDOR_CONTRIBUTOR";
      if (!(VENDOR_ROLES as readonly string[]).includes(role)) { report.errors.push({ row: i + 2, message: `Invalid vendor role "${row.role}"` }); continue; }
      const v = await db.vendor.upsert({ where: { orgId_name: { orgId, name: vendorName } }, create: { orgId, name: vendorName, tags: [] }, update: {} });
      vendorId = v.id;
    } else {
      role = role || "VIEWER";
      if (!(INTERNAL_ROLES as readonly string[]).includes(role) || role === "OWNER") { report.errors.push({ row: i + 2, message: `Invalid role "${row.role}"` }); continue; }
    }
    const name = row.name?.trim() || email.split("@")[0];
    const existing = await db.user.findUnique({ where: { orgId_email: { orgId, email } } });
    if (existing) {
      await db.user.update({ where: { id: existing.id }, data: { name, role, department: row.department?.trim() || existing.department, vendorId } });
      report.updated++;
      continue;
    }
    const temp = crypto.randomBytes(6).toString("base64url");
    await db.user.create({ data: { orgId, email, name, role, vendorId, department: row.department?.trim() || null, passwordHash: await hashPassword(temp) } });
    report.created++;
    if (sendInvites) {
      const t = templates.welcome({ org: org.name, name, loginUrl: `${process.env.APP_URL ?? "http://localhost:3000"}/login?org=${org.slug}`, tempPassword: org.ssoEnforced && !vendorId ? undefined : temp });
      await sendEmail(orgId, email, "welcome", t.subject, t.body);
    }
  }
  await audit(orgId, actorId, "users.bulk_import", "User", null, { created: report.created, updated: report.updated, errors: report.errors.length });
  return report;
}
