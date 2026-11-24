import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { can, isVendorRole } from "@/lib/rbac";
import { fileResponse } from "@/lib/file-response";

export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const att = await db.attachment.findUnique({ where: { id: (await ctx.params).id }, include: { submission: true } });
  if (!att || att.submission.orgId !== user.orgId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const allowed = isVendorRole(user.role) ? user.vendorId === att.submission.vendorId && can(user.role, "vendor.view") : can(user.role, "data.view");
  if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return fileResponse(att);
}
