import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { can, isVendorRole } from "@/lib/rbac";
import { applyFilters, exportTable, parseFilters, toCsv } from "@/lib/results";
import { audit } from "@/lib/audit";
import type { TemplateDefinition } from "@/lib/types";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user || isVendorRole(user.role) || !can(user.role, "data.view")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const c = await db.campaign.findFirst({ where: { id: (await ctx.params).id, orgId: user.orgId }, include: { templateVersion: true } });
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const def = c.templateVersion.definition as unknown as TemplateDefinition;
  const filters = parseFilters(def, sp);
  const all = await db.submission.findMany({
    where: { campaignId: c.id, orgId: user.orgId, ...(sp.get("all") ? {} : { status: { in: ["SUBMITTED", "APPROVED"] } }), ...(sp.get("period") ? { periodKey: sp.get("period")! } : {}) },
    orderBy: [{ periodEnd: "desc" }, { submittedAt: "desc" }], include: { vendor: { select: { name: true, code: true } } },
  });
  const subs = applyFilters(def, all, filters);
  const { header, rows } = exportTable(def, subs);
  await audit(user.orgId, user.id, "campaign.exported", "Campaign", c.id, { rows: rows.length, format: sp.get("format") ?? "csv", ...(filters.answer || filters.from || filters.to ? { filters: { ...filters } } : {}) });
  const base = c.name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();
  if (sp.get("format") === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Responses");
    ws.addRow(header).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((col) => { col.width = 22; });
    ws.views = [{ state: "frozen", ySplit: 1 }];
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${base}.xlsx"` } });
  }
  return new NextResponse("﻿" + toCsv(header, rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${base}.csv"` } });
}
