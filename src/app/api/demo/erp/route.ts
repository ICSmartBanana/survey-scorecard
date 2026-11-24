import { NextRequest, NextResponse } from "next/server";
import { erpAuthorized } from "@/lib/demo-systems";

/** Demo supplier ERP root: describes the available endpoints. */
export async function GET(req: NextRequest) {
  if (!erpAuthorized(req)) return NextResponse.json({ error: "unauthorized", hint: "send x-api-key" }, { status: 401 });
  return NextResponse.json({ system: "Demo supplier ERP", endpoints: ["/suppliers/{code}/kpis?from=YYYY-MM-DD&to=YYYY-MM-DD"] });
}
