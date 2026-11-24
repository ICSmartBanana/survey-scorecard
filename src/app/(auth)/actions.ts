"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, hashPassword, verifyPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { seedStarterFramework } from "@/lib/starter";
import { normalizeSlug, publicSignupEnabled } from "@/lib/instance";

export async function loginAction(_: unknown, form: FormData): Promise<{ error?: string }> {
  const slug = String(form.get("org") ?? "").trim().toLowerCase();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  let org = slug ? await db.organization.findUnique({ where: { slug } }) : null;
  if (!slug) {
    // No organization typed: infer it when the email belongs to exactly one organization.
    const matches = await db.user.findMany({ where: { email, active: true }, select: { org: true }, take: 2 });
    if (matches.length === 1) org = matches[0].org;
    else if (matches.length > 1) return { error: "This email is used in several organizations — please enter the organization ID." };
  }
  if (!org) return { error: slug ? `No organization with ID "${slug}". Vendor users sign in with the ID of the company that invited them.` : "Invalid email or password." };
  const user = await db.user.findUnique({ where: { orgId_email: { orgId: org.id, email } } });
  if (!user || !user.active || !user.passwordHash || !(await verifyPassword(password, user.passwordHash))) return { error: "Invalid email or password." };
  if (org.ssoEnforced && !user.vendorId && user.role !== "OWNER") return { error: "Your organization requires single sign-on. Use “Continue with SSO”." };
  await createSession(user.id);
  await audit(org.id, user.id, "auth.password_login", "User", user.id);
  redirect(user.vendorId ? "/portal" : "/dashboard");
}

type OrgForm = { orgName: string; slug: string; name: string; email: string; password: string };

function readOrgForm(form: FormData): OrgForm | { error: string } {
  const f = {
    orgName: String(form.get("orgName") ?? "").trim(),
    slug: normalizeSlug(String(form.get("slug") ?? "")),
    name: String(form.get("name") ?? "").trim(),
    email: String(form.get("email") ?? "").trim().toLowerCase(),
    password: String(form.get("password") ?? ""),
  };
  if (!f.orgName || !f.slug || !f.name || !f.email) return { error: "All fields are required." };
  if (f.password.length < 10) return { error: "Password must be at least 10 characters." };
  return f;
}

/** Adds the owner to a freshly created organization, seeds the starter framework and signs the owner in. */
async function finishNewOrg(orgId: string, f: OrgForm, action: string) {
  const user = await db.user.create({ data: { orgId, email: f.email, name: f.name, role: "OWNER", passwordHash: await hashPassword(f.password) } });
  await seedStarterFramework(orgId);
  await audit(orgId, user.id, action, "Organization", orgId);
  await createSession(user.id);
}

export async function signupAction(_: unknown, form: FormData): Promise<{ error?: string }> {
  if (!publicSignupEnabled()) return { error: "Sign-up is disabled on this installation. Ask your administrator for an account." };
  const f = readOrgForm(form);
  if ("error" in f) return f;
  if (await db.organization.findUnique({ where: { slug: f.slug } })) return { error: "That organization URL is taken." };
  const org = await db.organization.create({ data: { name: f.orgName, slug: f.slug } });
  await finishNewOrg(org.id, f, "org.created");
  redirect("/dashboard?welcome=1");
}

/** First-run setup: creates the first organization and its owner. Only works while no organization exists. */
export async function setupAction(_: unknown, form: FormData): Promise<{ error?: string }> {
  const f = readOrgForm(form);
  if ("error" in f) return f;
  // Serialise concurrent setup attempts and re-check inside the lock so only the very first one wins.
  const claimed = await db.$transaction(async (tx) => {
    await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(727274)::text");
    if ((await tx.organization.count()) > 0) return false;
    return (await tx.organization.create({ data: { name: f.orgName, slug: f.slug } })).id;
  });
  if (!claimed) return { error: "Setup has already been completed. Sign in instead." };
  await finishNewOrg(claimed, f, "org.setup");
  redirect("/dashboard?welcome=1");
}
