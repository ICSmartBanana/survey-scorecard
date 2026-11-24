import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const orgs = await db.organization.count();
    return NextResponse.json({ ok: true, db: "up", orgs, demoReady: Boolean(await db.organization.findUnique({ where: { slug: "acme" }, select: { id: true } })) });
  } catch (e) {
    return NextResponse.json({ ok: false, db: "down", error: (e as Error).message.split("\n").slice(-3).join(" ") }, { status: 503 });
  }
}
