import type { Role } from "./types";

export type Permission =
  | "org.manage" | "users.manage" | "sso.manage"
  | "vendors.manage" | "framework.manage" | "campaigns.manage"
  | "submissions.review" | "data.view" | "audit.view" | "integrations.manage"
  | "vendor.users.manage" | "vendor.integrations.manage" | "vendor.fill" | "vendor.submit" | "vendor.view";

const INTERNAL_VIEW: Permission[] = ["data.view"];
const MATRIX: Record<Role, Permission[]> = {
  OWNER: ["org.manage", "integrations.manage", "users.manage", "sso.manage", "vendors.manage", "framework.manage", "campaigns.manage", "submissions.review", "data.view", "audit.view"],
  ADMIN: ["integrations.manage", "users.manage", "sso.manage", "vendors.manage", "framework.manage", "campaigns.manage", "submissions.review", "data.view", "audit.view"],
  MANAGER: ["vendors.manage", "framework.manage", "campaigns.manage", "submissions.review", "data.view"],
  REVIEWER: ["submissions.review", "data.view"],
  VIEWER: INTERNAL_VIEW,
  VENDOR_ADMIN: ["vendor.users.manage", "vendor.integrations.manage", "vendor.fill", "vendor.submit", "vendor.view"],
  VENDOR_CONTRIBUTOR: ["vendor.fill", "vendor.view"],
  VENDOR_VIEWER: ["vendor.view"],
};

export function can(role: string, perm: Permission): boolean {
  return (MATRIX[role as Role] ?? []).includes(perm);
}
export const isVendorRole = (role: string) => role.startsWith("VENDOR_");
export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner", ADMIN: "Admin", MANAGER: "Manager", REVIEWER: "Reviewer", VIEWER: "Viewer",
  VENDOR_ADMIN: "Vendor admin", VENDOR_CONTRIBUTOR: "Vendor contributor", VENDOR_VIEWER: "Vendor viewer",
};
export const permissionsFor = (role: string) => MATRIX[role as Role] ?? [];
