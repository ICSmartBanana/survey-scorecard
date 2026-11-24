import { NextRequest, NextResponse } from "next/server";
import { accessByToken, attachmentView } from "@/lib/survey-access";
export async function GET(_: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const a = await accessByToken((await ctx.params).token);
  if (!a) return NextResponse.json({ error: "Survey not found" }, { status: 404 });
  return NextResponse.json({ status: a.sub.status, answers: a.sub.answers, meta: a.sub.answerMeta, attachments: a.sub.attachments.map(attachmentView) });
}
