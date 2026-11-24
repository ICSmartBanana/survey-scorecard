import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { fromScim, scimAuth, scimError, toScim, type ScimUserBody } from "@/lib/scim";
import { INTERNAL_ROLES } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };
async function load(req: NextRequest, ctx: Ctx) {
  const orgId = await scimAuth(req);
  if (!orgId) return { err: scimError(401, "Invalid token") };
  const { id } = await ctx.params;
  const user = await db.user.findFirst({ where: { id, orgId, vendorId: null } });
  if (!user) return { err: scimError(404, "User not found") };
  return { orgId, user };
}
const validRole = (r?: string) => (r && (INTERNAL_ROLES as readonly string[]).includes(r) && r !== "OWNER" ? r : undefined);

export async function GET(req: NextRequest, ctx: Ctx) {
  const r = await load(req, ctx);
  return r.err ?? NextResponse.json(toScim(r.user!));
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const r = await load(req, ctx);
  if (r.err) return r.err;
  const b = fromScim((await req.json()) as ScimUserBody);
  const u = await db.user.update({ where: { id: r.user!.id }, data: { name: b.name, email: b.email || undefined, active: b.active ?? true, externalId: b.externalId, department: b.department, role: validRole(b.role) } });
  await audit(r.orgId!, null, "user.scim_updated", "User", u.id);
  return NextResponse.json(toScim(u));
}

/** Supports the PATCH shapes Okta / Entra ID send (replace active / name / role). */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const r = await load(req, ctx);
  if (r.err) return r.err;
  const body = (await req.json()) as { Operations?: { op: string; path?: string; value: unknown }[] };
  const data: { active?: boolean; name?: string; role?: string; department?: string } = {};
  for (const op of body.Operations ?? []) {
    if (op.op.toLowerCase() !== "replace" && op.op.toLowerCase() !== "add") continue;
    const vals = op.path ? { [op.path]: op.value } : (op.value as Record<string, unknown>);
    for (const [k, v] of Object.entries(vals ?? {})) {
      if (k === "active") data.active = v === true || v === "True" || v === "true";
      else if (k === "displayName" || k === "name.formatted") data.name = String(v);
      else if (k.startsWith("roles")) data.role = validRole(String(Array.isArray(v) ? (v[0] as { value: string })?.value : (v as { value?: string })?.value ?? v).toUpperCase());
      else if (k.endsWith("department")) data.department = String(v);
    }
  }
  const u = await db.user.update({ where: { id: r.user!.id }, data });
  if (data.active === false) await db.session.deleteMany({ where: { userId: u.id } });
  await audit(r.orgId!, null, "user.scim_patched", "User", u.id, data);
  return NextResponse.json(toScim(u));
}

/** Deprovision = deactivate (keeps history for the audit trail). */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const r = await load(req, ctx);
  if (r.err) return r.err;
  await db.user.update({ where: { id: r.user!.id }, data: { active: false } });
  await db.session.deleteMany({ where: { userId: r.user!.id } });
  await audit(r.orgId!, null, "user.scim_deactivated", "User", r.user!.id);
  return new NextResponse(null, { status: 204 });
}
