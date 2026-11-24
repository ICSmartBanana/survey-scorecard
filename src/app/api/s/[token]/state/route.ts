import { NextRequest, NextResponse } from "next/server";
import { accessByToken, attachmentView } from "@/lib/survey-access";
import { processAttachment } from "@/lib/agents/pipeline";
export async function GET(_: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const a = await accessByToken((await ctx.params).token);
  if (!a) return NextResponse.json({ error: "Survey not found" }, { status: 404 });
  // Safety net for hosts where background work after the response is dropped: process stalled uploads inline.
  const stalled = a.sub.attachments.filter((x) => x.status === "UPLOADED" && Date.now() - x.createdAt.getTime() > 8000);
  if (stalled.length) {
    for (const x of stalled) await processAttachment(x.id);
    const fresh = await accessByToken((await ctx.params).token);
    if (fresh) return NextResponse.json({ status: fresh.sub.status, answers: fresh.sub.answers, meta: fresh.sub.answerMeta, attachments: fresh.sub.attachments.map(attachmentView) });
  }
  return NextResponse.json({ status: a.sub.status, answers: a.sub.answers, meta: a.sub.answerMeta, attachments: a.sub.attachments.map(attachmentView) });
}
