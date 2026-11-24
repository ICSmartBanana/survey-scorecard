import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureDemoExtras } from "@/lib/connectors/demo-setup";
import { runScheduler } from "@/lib/scheduler";

export const maxDuration = 60;

/** Operator-only: idempotently add newer demo features to the existing demo org. Bearer CRON_SECRET. */
export async function POST(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const org = await db.organization.findUnique({ where: { slug: "acme" } });
  if (!org) return NextResponse.json({ error: "demo org not found" }, { status: 404 });
  await ensureDemoExtras(org.id);
  const sched = await runScheduler();
  return NextResponse.json({ ok: true, scheduler: sched });
}
