"use server";
import { revalidatePath } from "next/cache";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { INTERNAL_ROLES } from "@/lib/types";

export async function saveSso(form: FormData) {
  const u = await requireUser("sso.manage");
  const issuer = String(form.get("issuer")).trim();
  const clientId = String(form.get("clientId")).trim();
  const secret = String(form.get("clientSecret") ?? "");
  const defaultRole = String(form.get("defaultRole"));
  if (!(INTERNAL_ROLES as readonly string[]).includes(defaultRole) || defaultRole === "OWNER") throw new Error("Invalid default role");
  const existing = await db.ssoConfig.findUnique({ where: { orgId: u.orgId } });
  const data = { issuer, clientId, emailDomains: String(form.get("emailDomains")).toLowerCase(), defaultRole, jitProvision: form.get("jit") === "on", clientSecret: secret || existing?.clientSecret || "" };
  await db.ssoConfig.upsert({ where: { orgId: u.orgId }, create: { orgId: u.orgId, ...data }, update: data });
  await db.organization.update({ where: { id: u.orgId }, data: { ssoEnforced: form.get("enforce") === "on" } });
  await audit(u.orgId, u.id, "sso.configured", "SsoConfig", null, { issuer, clientId, enforced: form.get("enforce") === "on" });
  revalidatePath("/settings");
}

export async function createScimToken(_: unknown, form: FormData): Promise<{ token?: string }> {
  const u = await requireUser("sso.manage");
  const token = `scim_${crypto.randomBytes(24).toString("base64url")}`;
  await db.scimToken.create({ data: { orgId: u.orgId, name: String(form.get("name") || "SCIM"), tokenHash: crypto.createHash("sha256").update(token).digest("hex") } });
  await audit(u.orgId, u.id, "scim.token_created", "ScimToken");
  revalidatePath("/settings");
  return { token };
}

export async function revokeScimToken(form: FormData) {
  const u = await requireUser("sso.manage");
  await db.scimToken.deleteMany({ where: { id: String(form.get("id")), orgId: u.orgId } });
  await audit(u.orgId, u.id, "scim.token_revoked", "ScimToken", String(form.get("id")));
  revalidatePath("/settings");
}

export async function saveRetention(form: FormData) {
  const u = await requireUser("sso.manage");
  const months = Math.max(24, Math.min(240, Number(form.get("months") || 24)));
  await db.organization.update({ where: { id: u.orgId }, data: { retentionMonths: months } });
  await audit(u.orgId, u.id, "org.retention", "Organization", u.orgId, { months });
  revalidatePath("/settings");
}
