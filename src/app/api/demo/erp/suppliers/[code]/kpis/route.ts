import { NextRequest, NextResponse } from "next/server";
import { DEMO_SUPPLIERS, erpKpis, erpAuthorized } from "@/lib/demo-systems";

/** Demo supplier ERP: GET /api/demo/erp/suppliers/{code}/kpis?from=YYYY-MM-DD&to=YYYY-MM-DD (x-api-key). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  if (!erpAuthorized(req)) return NextResponse.json({ error: "unauthorized", hint: "send x-api-key" }, { status: 401 });
  const { code } = await ctx.params;
  if (!DEMO_SUPPLIERS[code]) return NextResponse.json({ error: `unknown supplier ${code}` }, { status: 404 });
  const from = req.nextUrl.searchParams.get("from") ?? "2026-07-01";
  const to = req.nextUrl.searchParams.get("to") ?? "2026-09-30";
  return NextResponse.json(erpKpis(code, from, to));
}
