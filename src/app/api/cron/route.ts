import { NextRequest, NextResponse } from "next/server";
import { runScheduler } from "@/lib/scheduler";

/** Hit every 5-15 minutes from any cron (Vercel Cron, GitHub Actions, k8s CronJob) or run `npm run worker`. */
export async function POST(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await runScheduler());
}
