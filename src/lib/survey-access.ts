import { db } from "./db";
import { currentUser } from "./auth";
import { can, isVendorRole } from "./rbac";
import { REVIEWER_ONLY_CHECKS } from "./agents/verify";

export const EDITABLE = ["PENDING", "IN_PROGRESS", "CHANGES_REQUESTED"];

/**
 * Resolve a survey link. The unguessable token is the credential (vendors without accounts can
 * respond from the email). If a vendor user of this vendor is signed in, their role applies instead,
 * so e.g. contributors can fill but only vendor admins submit.
 */
export async function accessByToken(token: string) {
  const sub = await db.submission.findUnique({
    where: { accessToken: token },
    include: { vendor: true, org: true, campaign: { include: { templateVersion: true } }, attachments: { orderBy: { createdAt: "asc" } } },
  });
  if (!sub || sub.campaign.status === "CLOSED" || (sub.vendor && sub.vendor.status !== "ACTIVE")) return null;
  const user = await currentUser();
  let role = "VENDOR_ADMIN";
  let actorId: string | null = null;
  if (user && user.orgId === sub.orgId) {
    if (isVendorRole(user.role) && sub.vendorId && user.vendorId === sub.vendorId) { role = user.role; actorId = user.id; }
    else if (!isVendorRole(user.role)) { role = "VENDOR_VIEWER"; actorId = user.id; } // internal staff opening the vendor link: read-only
  }
  const editable = EDITABLE.includes(sub.status);
  return { sub, actorId, canFill: editable && can(role, "vendor.fill"), canSubmit: editable && can(role, "vendor.submit") };
}

/**
 * Client view of an attachment. Vendors (the default) don't see reviewer-only checks — duplicate and
 * forensic signals name other vendors or reveal what we look for — nor the stored fingerprint/forensics.
 */
type AttachmentRow = { id: string; questionKey: string; filename: string; status: string; agent: string | null; summary: string | null; documentType: string | null; extraction: unknown; checks: unknown; error: string | null };
export const reviewerAttachmentView = (a: AttachmentRow) => view(a, true);
export const attachmentView = (a: AttachmentRow) => view(a, false);
function view(a: AttachmentRow, reviewer: boolean) {
  let extraction = a.extraction, checks = a.checks;
  if (!reviewer) {
    if (extraction && typeof extraction === "object") {
      const { fingerprint: _f, forensics: _x, ...rest } = extraction as Record<string, unknown>;
      void _f; void _x;
      extraction = rest;
    }
    if (Array.isArray(checks)) checks = (checks as { code: string }[]).filter((c) => !REVIEWER_ONLY_CHECKS.has(c.code));
  }
  return { id: a.id, questionKey: a.questionKey, filename: a.filename, status: a.status, agent: a.agent, summary: a.summary, documentType: a.documentType, extraction: extraction as never, checks: checks as never, error: a.error };
}
