import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { can, isVendorRole } from "@/lib/rbac";
import { toCsv } from "@/lib/results";
import { audit } from "@/lib/audit";
import { scoresExportTable } from "@/lib/scorecard";

/** Latest score per vendor with overall grade and every group score (CSV or Excel). */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || isVendorRole(user.role) || !can(user.role, "data.view")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [vendors, groups] = await Promise.all([
    db.vendor.findMany({ where: { orgId: user.orgId }, orderBy: { name: "asc" }, include: { scores: { orderBy: { periodEnd: "desc" }, take: 1 } } }),
    db.parameterGroup.findMany({ where: { orgId: user.orgId }, orderBy: { key: "asc" }, include: { parent: { select: { key: true } } } }),
  ]);
  const { header, rows } = scoresExportTable(
    vendors.map((v) => ({ name: v.name, code: v.code, category: v.category, status: v.status, latest: v.scores[0] ?? null })),
    groups.map((g) => ({ key: g.key, name: g.name, parentKey: g.parent?.key ?? null })),
  );
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  await audit(user.orgId, user.id, "vendors.scores_exported", "Vendor", null, { rows: rows.length, format });
  const base = `vendor-scores-${new Date().toISOString().slice(0, 10)}`;
  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Scores");
    ws.addRow(header).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((col, i) => { col.width = i === 0 ? 30 : i < 8 ? 14 : 22; });
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${base}.xlsx"` } });
  }
  return new NextResponse("﻿" + toCsv(header, rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${base}.csv"` } });
}
