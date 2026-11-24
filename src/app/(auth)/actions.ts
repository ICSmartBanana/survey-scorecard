"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, hashPassword, verifyPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { seedStarterFramework } from "@/lib/starter";

export async function loginAction(_: unknown, form: FormData): Promise<{ error?: string }> {
  const slug = String(form.get("org") ?? "").trim().toLowerCase();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const org = await db.organization.findUnique({ where: { slug } });
  if (!org) return { error: "Organization not found." };
  const user = await db.user.findUnique({ where: { orgId_email: { orgId: org.id, email } } });
  if (!user || !user.active || !user.passwordHash || !(await verifyPassword(password, user.passwordHash))) return { error: "Invalid email or password." };
  if (org.ssoEnforced && !user.vendorId && user.role !== "OWNER") return { error: "Your organization requires single sign-on. Use “Continue with SSO”." };
  await createSession(user.id);
  await audit(org.id, user.id, "auth.password_login", "User", user.id);
  redirect(user.vendorId ? "/portal" : "/dashboard");
}

export async function signupAction(_: unknown, form: FormData): Promise<{ error?: string }> {
  const orgName = String(form.get("orgName") ?? "").trim();
  const slug = String(form.get("slug") ?? "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-");
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!orgName || !slug || !name || !email) return { error: "All fields are required." };
  if (password.length < 10) return { error: "Password must be at least 10 characters." };
  if (await db.organization.findUnique({ where: { slug } })) return { error: "That organization URL is taken." };
  const org = await db.organization.create({ data: { name: orgName, slug } });
  const user = await db.user.create({ data: { orgId: org.id, email, name, role: "OWNER", passwordHash: await hashPassword(password) } });
  await seedStarterFramework(org.id);
  await audit(org.id, user.id, "org.created", "Organization", org.id);
  await createSession(user.id);
  redirect("/dashboard?welcome=1");
}
