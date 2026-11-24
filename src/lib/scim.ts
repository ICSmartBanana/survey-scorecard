import { NextRequest, NextResponse } from "next/server";
import { db } from "./db";
import crypto from "node:crypto";
import type { User } from "@prisma/client";

export async function scimAuth(req: NextRequest) {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) return null;
  const t = await db.scimToken.findUnique({ where: { tokenHash: crypto.createHash("sha256").update(token).digest("hex") } });
  return t?.orgId ?? null;
}

export const scimError = (status: number, detail: string) =>
  NextResponse.json({ schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"], status: String(status), detail }, { status });

export function toScim(u: User) {
  const [givenName, ...rest] = u.name.split(" ");
  return {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
    id: u.id, externalId: u.externalId ?? undefined, userName: u.email, active: u.active,
    name: { formatted: u.name, givenName, familyName: rest.join(" ") },
    emails: [{ value: u.email, primary: true }],
    roles: [{ value: u.role }],
    ...(u.department ? { "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User": { department: u.department } } : {}),
    meta: { resourceType: "User", created: u.createdAt.toISOString() },
  };
}

export interface ScimUserBody {
  userName?: string; externalId?: string; active?: boolean; displayName?: string;
  name?: { formatted?: string; givenName?: string; familyName?: string };
  emails?: { value: string; primary?: boolean }[];
  roles?: { value: string }[];
  "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User"?: { department?: string };
}

export function fromScim(b: ScimUserBody) {
  const email = (b.emails?.find((e) => e.primary)?.value ?? b.emails?.[0]?.value ?? b.userName ?? "").toLowerCase();
  const name = b.displayName ?? b.name?.formatted ?? [b.name?.givenName, b.name?.familyName].filter(Boolean).join(" ") ?? email;
  const role = b.roles?.[0]?.value?.toUpperCase();
  return { email, name: name || email, externalId: b.externalId, active: b.active, role, department: b["urn:ietf:params:scim:schemas:extension:enterprise:2.0:User"]?.department };
}
