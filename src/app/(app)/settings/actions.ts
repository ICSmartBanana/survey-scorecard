"use server";
import { revalidatePath } from "next/cache";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { INTERNAL_ROLES } from "@/lib/types";
import type { Prisma } from "@prisma/client";
import { cleanText, normalizeHex, safeLogoUrl, type Branding } from "@/lib/brand";
import { normalizeLang } from "@/lib/i18n";
import { assertPublicUrl } from "@/lib/connectors/ssrf";
import { deliver, newSecret, parseEvents } from "@/lib/webhooks";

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

export async function saveBranding(_: unknown, form: FormData): Promise<{ ok?: boolean; errors?: string[] }> {
  const u = await requireUser("sso.manage");
  const errors: string[] = [];
  const raw = (k: string) => String(form.get(k) ?? "").trim();
  const branding: Branding = {};
  if (raw("logoUrl")) { const l = safeLogoUrl(raw("logoUrl")); if (l) branding.logoUrl = l; else errors.push("Logo URL must be an http(s) address."); }
  for (const k of ["primaryColor", "accentColor"] as const) {
    if (!raw(k)) continue;
    const c = normalizeHex(raw(k));
    if (c) branding[k] = c; else errors.push(`${k === "primaryColor" ? "Primary" : "Accent"} color must be a hex color like #4f7a64.`);
  }
  if (raw("appName")) branding.appName = cleanText(raw("appName"), 60);
  if (raw("emailFromName")) branding.emailFromName = cleanText(raw("emailFromName"), 60);
  const lang = raw("defaultLanguage");
  if (lang && !normalizeLang(lang)) errors.push("Default language must be a language code such as en, fr or pt-br.");
  if (errors.length) return { errors };
  const settings = { ...((u.org.settings ?? {}) as Record<string, unknown>), defaultLanguage: normalizeLang(lang) ?? undefined };
  if (!settings.defaultLanguage) delete settings.defaultLanguage;
  await db.organization.update({ where: { id: u.orgId }, data: { branding: branding as Prisma.InputJsonValue, settings: settings as Prisma.InputJsonValue } });
  await audit(u.orgId, u.id, "org.branding", "Organization", u.orgId, { ...branding, defaultLanguage: settings.defaultLanguage ?? null } as Prisma.InputJsonValue);
  revalidatePath("/settings");
  return { ok: true };
}

export async function createWebhook(_: unknown, form: FormData): Promise<{ secret?: string; error?: string }> {
  const u = await requireUser("integrations.manage");
  const url = String(form.get("url") ?? "").trim();
  const events = parseEvents(form.getAll("events").map(String));
  if (!events.length) return { error: "Pick at least one event." };
  try { await assertPublicUrl(url); } catch (e) { return { error: (e as Error).message }; }
  if ((await db.webhook.count({ where: { orgId: u.orgId } })) >= 20) return { error: "At most 20 webhooks per organization." };
  const secret = newSecret();
  const w = await db.webhook.create({ data: { orgId: u.orgId, url, events, secret } });
  await audit(u.orgId, u.id, "webhook.created", "Webhook", w.id, { url, events });
  revalidatePath("/settings");
  return { secret };
}

export async function deleteWebhook(form: FormData) {
  const u = await requireUser("integrations.manage");
  const id = String(form.get("id"));
  await db.webhook.deleteMany({ where: { id, orgId: u.orgId } });
  await audit(u.orgId, u.id, "webhook.deleted", "Webhook", id);
  revalidatePath("/settings");
}

export async function testWebhook(form: FormData) {
  const u = await requireUser("integrations.manage");
  const w = await db.webhook.findFirst({ where: { id: String(form.get("id")), orgId: u.orgId } });
  if (!w) return;
  await deliver(w, "webhook.test", { message: `Test delivery from ${u.org.name}`, webhookId: w.id, sentBy: u.email });
  await audit(u.orgId, u.id, "webhook.tested", "Webhook", w.id);
  revalidatePath("/settings");
}
