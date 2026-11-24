"use server";
import { revalidatePath } from "next/cache";
import Papa from "papaparse";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { requireUser, hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sendEmail, templates } from "@/lib/email";
import { VENDOR_ROLES } from "@/lib/types";

async function addVendorUser(orgId: string, orgName: string, orgSlug: string, vendorId: string, email: string, name: string, role: string) {
  email = email.trim().toLowerCase();
  if (!email) return;
  const existing = await db.user.findUnique({ where: { orgId_email: { orgId, email } } });
  if (existing) {
    if (existing.vendorId !== vendorId) throw new Error(`${email} already belongs to another account in this organization`);
    await db.user.update({ where: { id: existing.id }, data: { role, name: name || existing.name, active: true } });
    return;
  }
  const temp = crypto.randomBytes(6).toString("base64url");
  await db.user.create({ data: { orgId, vendorId, email, name: name || email.split("@")[0], role, passwordHash: await hashPassword(temp) } });
  const t = templates.welcome({ org: orgName, name: name || email, loginUrl: `${process.env.APP_URL ?? "http://localhost:3000"}/login?org=${orgSlug}`, tempPassword: temp });
  await sendEmail(orgId, email, "welcome", t.subject, t.body);
}

export async function createVendor(form: FormData) {
  const u = await requireUser("vendors.manage");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return;
  const v = await db.vendor.create({ data: { orgId: u.orgId, name, code: String(form.get("code") || "") || null, category: String(form.get("category") || "") || null, country: String(form.get("country") || "") || null, tags: [] } });
  const email = String(form.get("contactEmail") ?? "");
  if (email) await addVendorUser(u.orgId, u.org.name, u.org.slug, v.id, email, String(form.get("contactName") ?? ""), "VENDOR_ADMIN");
  await audit(u.orgId, u.id, "vendor.created", "Vendor", v.id);
  revalidatePath("/vendors");
}

/** CSV columns: name, code, category, country, contact_email, contact_name */
export async function importVendors(_: unknown, form: FormData): Promise<{ message: string }> {
  const u = await requireUser("vendors.manage");
  const file = form.get("file") as File | null;
  const text = file && file.size ? await file.text() : String(form.get("csv") ?? "");
  const { data } = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_") });
  let created = 0, updated = 0; const errors: string[] = [];
  for (const [i, r] of data.entries()) {
    const name = r.name?.trim();
    if (!name) { errors.push(`Row ${i + 2}: missing name`); continue; }
    const exists = await db.vendor.findUnique({ where: { orgId_name: { orgId: u.orgId, name } } });
    const v = await db.vendor.upsert({
      where: { orgId_name: { orgId: u.orgId, name } },
      create: { orgId: u.orgId, name, code: r.code || null, category: r.category || null, country: r.country || null, tags: [] },
      update: { code: r.code || undefined, category: r.category || undefined, country: r.country || undefined },
    });
    exists ? updated++ : created++;
    try { if (r.contact_email) await addVendorUser(u.orgId, u.org.name, u.org.slug, v.id, r.contact_email, r.contact_name ?? "", "VENDOR_ADMIN"); }
    catch (e) { errors.push(`Row ${i + 2}: ${(e as Error).message}`); }
  }
  await audit(u.orgId, u.id, "vendors.bulk_import", "Vendor", null, { created, updated });
  revalidatePath("/vendors");
  return { message: `${created} created, ${updated} updated${errors.length ? `. ${errors.length} problem(s): ${errors.slice(0, 5).join("; ")}` : "."}` };
}

export async function inviteVendorUser(form: FormData) {
  const u = await requireUser("vendors.manage");
  const vendorId = String(form.get("vendorId"));
  const role = String(form.get("role"));
  if (!(VENDOR_ROLES as readonly string[]).includes(role)) throw new Error("Invalid role");
  const v = await db.vendor.findFirstOrThrow({ where: { id: vendorId, orgId: u.orgId } });
  await addVendorUser(u.orgId, u.org.name, u.org.slug, v.id, String(form.get("email")), String(form.get("name") ?? ""), role);
  await audit(u.orgId, u.id, "vendor_user.invited", "Vendor", v.id, { email: String(form.get("email")), role });
  revalidatePath(`/vendors/${vendorId}`);
}

export async function setVendorStatus(form: FormData) {
  const u = await requireUser("vendors.manage");
  const id = String(form.get("vendorId"));
  const status = String(form.get("status")) === "INACTIVE" ? "INACTIVE" : "ACTIVE";
  await db.vendor.updateMany({ where: { id, orgId: u.orgId }, data: { status } });
  await audit(u.orgId, u.id, "vendor.status", "Vendor", id, { status });
  revalidatePath(`/vendors/${id}`);
}
