import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { accessByToken } from "@/lib/survey-access";
import { allQuestions, type TemplateDefinition } from "@/lib/types";

/** Partial autosave. Every changed value is recorded in the answer history. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const a = await accessByToken((await ctx.params).token);
  if (!a) return NextResponse.json({ error: "Survey not found" }, { status: 404 });
  if (!a.canFill) return NextResponse.json({ error: "This survey can't be edited" }, { status: 403 });
  const { answers: incoming } = (await req.json()) as { answers: Record<string, unknown> };
  const def = a.sub.campaign.templateVersion.definition as unknown as TemplateDefinition;
  const editable = allQuestions(def).filter((q) => q.type !== "file" && q.type !== "computed" && q.answeredBy !== "org");
  const allowed = new Set([...editable.map((q) => q.key), ...editable.filter((q) => q.allowOther).map((q) => `${q.key}__other`)]);
  const answers = { ...(a.sub.answers as Record<string, unknown>) };
  const meta = { ...(a.sub.answerMeta as Record<string, unknown>) };
  const changes: Prisma.AnswerChangeCreateManyInput[] = [];
  for (const [k, v] of Object.entries(incoming ?? {})) {
    if (!allowed.has(k)) continue;
    if (JSON.stringify(answers[k] ?? null) === JSON.stringify(v ?? null)) continue;
    changes.push({ submissionId: a.sub.id, questionKey: k, oldValue: (answers[k] ?? null) as Prisma.InputJsonValue, newValue: (v ?? null) as Prisma.InputJsonValue, source: "vendor", actorId: a.actorId });
    answers[k] = v;
    meta[k] = { source: "vendor" };
  }
  if (changes.length) {
    await db.$transaction([
      db.submission.update({ where: { id: a.sub.id }, data: { answers: answers as Prisma.InputJsonValue, answerMeta: meta as Prisma.InputJsonValue, status: a.sub.status === "PENDING" ? "IN_PROGRESS" : a.sub.status } }),
      db.answerChange.createMany({ data: changes }),
    ]);
  }
  return NextResponse.json({ ok: true, changed: changes.length });
}
