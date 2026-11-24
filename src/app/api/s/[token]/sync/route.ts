import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessByToken } from "@/lib/survey-access";
import { runDataSync } from "@/lib/agents/data-agent";

export const maxDuration = 60;

/**
 * "Fill from my connected systems": runs the data agent limited to the SUPPLIER's own connectors, which only
 * fill supplier-answered questions and never overwrite values the supplier typed. Returns the fresh answers.
 */
export async function POST(_: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const a = await accessByToken((await ctx.params).token);
  if (!a) return NextResponse.json({ error: "Survey not found" }, { status: 404 });
  if (!a.canFill || !a.sub.vendorId) return NextResponse.json({ error: "This survey can't be edited" }, { status: 403 });
  const systems = await db.connector.findMany({ where: { orgId: a.sub.orgId, vendorId: a.sub.vendorId, status: "ACTIVE" }, select: { name: true } });
  if (!systems.length) return NextResponse.json({ error: "Your company has no active connected systems." }, { status: 400 });
  const recent = await db.syncRun.findFirst({ where: { submissionId: a.sub.id, status: "RUNNING", startedAt: { gt: new Date(Date.now() - 60000) } } });
  if (recent) return NextResponse.json({ error: "A sync is already running — try again in a moment." }, { status: 429 });

  const r = await runDataSync(a.sub.id, { actorId: a.actorId, scope: "vendor" });
  if (r.filled && a.sub.status === "PENDING") await db.submission.update({ where: { id: a.sub.id }, data: { status: "IN_PROGRESS" } });
  const fresh = await db.submission.findUniqueOrThrow({ where: { id: a.sub.id }, select: { answers: true, answerMeta: true, status: true } });
  return NextResponse.json({
    filled: r.filled, found: r.values.length, systems: systems.map((s) => s.name),
    problems: r.log.filter((l) => !l.ok).map((l) => `${l.connector ? `${l.connector}: ` : ""}${l.action}${l.detail ? ` — ${l.detail}` : ""}`),
    status: fresh.status, answers: fresh.answers, meta: fresh.answerMeta,
  });
}
