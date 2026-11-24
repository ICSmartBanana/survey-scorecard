import type { Prisma } from "@prisma/client";
import { can, isVendorRole } from "../rbac";

type U = { orgId: string; role: string; vendorId: string | null };

/**
 * Which connectors a user may manage: org admins manage every connector of their org; vendor admins
 * only their own vendor's connectors. null = none.
 */
export function manageableConnectors(u: U): Prisma.ConnectorWhereInput | null {
  if (isVendorRole(u.role)) return u.vendorId && can(u.role, "vendor.integrations.manage") ? { orgId: u.orgId, vendorId: u.vendorId } : null;
  return can(u.role, "integrations.manage") ? { orgId: u.orgId } : null;
}

export const connectorPagePath = (u: { role: string }, id: string) => (isVendorRole(u.role) ? `/portal/connectors/${id}` : `/connectors/${id}`);
