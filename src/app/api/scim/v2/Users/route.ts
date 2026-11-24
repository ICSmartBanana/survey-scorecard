import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { fromScim, scimAuth, scimError, toScim, type ScimUserBody } from "@/lib/scim";
import { INTERNAL_ROLES } from "@/lib/types";

export async function GET(req: NextRequest) {
  const orgId = await scimAuth(req);
  if (!orgId) return scimError(401, "Invalid token");
  const filter = req.nextUrl.searchParams.get("filter") ?? "";
  const m = filter.match(/userName eq "([^"]+)"/i);
  const start = Math.max(1, Number(req.nextUrl.searchParams.get("startIndex") ?? 1));
  const count = Math.min(200, Number(req.nextUrl.searchParams.get("count") ?? 100));
  const where = { orgId, vendorId: null, ...(m ? { email: m[1].toLowerCase() } : {}) };
  const [total, users] = await Promise.all([db.user.count({ where }), db.user.findMany({ where, skip: start - 1, take: count, orderBy: { createdAt: "asc" } })]);
  return NextResponse.json({ schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"], totalResults: total, startIndex: start, itemsPerPage: users.length, Resources: users.map(toScim) });
}

export async function POST(req: NextRequest) {
  const orgId = await scimAuth(req);
  if (!orgId) return scimError(401, "Invalid token");
  const b = fromScim((await req.json()) as ScimUserBody);
  if (!b.email) return scimError(400, "userName or emails required");
  if (await db.user.findUnique({ where: { orgId_email: { orgId, email: b.email } } })) return scimError(409, "User already exists");
  const role = b.role && (INTERNAL_ROLES as readonly string[]).includes(b.role) && b.role !== "OWNER" ? b.role : (await db.ssoConfig.findUnique({ where: { orgId } }))?.defaultRole ?? "VIEWER";
  const u = await db.user.create({ data: { orgId, email: b.email, name: b.name, role, externalId: b.externalId, active: b.active ?? true, department: b.department } });
  await audit(orgId, null, "user.scim_created", "User", u.id, { email: u.email });
  return NextResponse.json(toScim(u), { status: 201 });
}
