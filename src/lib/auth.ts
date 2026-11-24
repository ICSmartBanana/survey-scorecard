import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { can, isVendorRole, type Permission } from "./rbac";

const COOKIE = "assay_session";
const TTL_DAYS = 14;

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const verifyPassword = (p: string, h: string) => bcrypt.compare(p, h);
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
export const sha256 = (s: string | Buffer) => crypto.createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + TTL_DAYS * 86400000);
  await db.session.create({ data: { token: sha256(token), userId, expiresAt } });
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", expires: expiresAt, path: "/" });
}

export async function destroySession() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await db.session.deleteMany({ where: { token: sha256(t) } });
  jar.delete(COOKIE);
}

export async function currentUser() {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const s = await db.session.findUnique({ where: { token: sha256(t) }, include: { user: { include: { org: true, vendor: true } } } });
  if (!s || s.expiresAt < new Date() || !s.user.active) return null;
  return s.user;
}
export type SessionUser = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

/** Internal (org) user with a permission; vendor users are redirected to their portal. */
export async function requireUser(perm: Permission = "data.view"): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (isVendorRole(u.role)) redirect("/portal");
  if (!can(u.role, perm)) redirect("/dashboard?denied=1");
  return u;
}

export async function requireVendorUser(perm: Permission = "vendor.view"): Promise<SessionUser & { vendorId: string }> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!isVendorRole(u.role) || !u.vendorId) redirect("/dashboard");
  if (!can(u.role, perm)) redirect("/portal?denied=1");
  return u as SessionUser & { vendorId: string };
}
