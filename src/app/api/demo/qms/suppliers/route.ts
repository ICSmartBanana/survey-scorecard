import { NextRequest, NextResponse } from "next/server";
import { DEMO_SUPPLIERS, qmsAuthorized } from "@/lib/demo-systems";
export async function GET(req: NextRequest) {
  if (!qmsAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ suppliers: Object.entries(DEMO_SUPPLIERS).map(([code, name]) => ({ code, name, quality_url: `/suppliers/${code}/quality?from=YYYY-MM-DD&to=YYYY-MM-DD` })) });
}
