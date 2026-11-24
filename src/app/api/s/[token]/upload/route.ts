import { NextRequest, NextResponse, after } from "next/server";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { accessByToken, attachmentView } from "@/lib/survey-access";
import { putObject, deleteObject } from "@/lib/storage";
import { processAttachment } from "@/lib/agents/pipeline";
import { allQuestions, type TemplateDefinition } from "@/lib/types";

const MAX_BYTES = 50 * 1024 * 1024;
/** Re-read the submission so concurrent autosaves / AI prefills aren't clobbered. */
async function syncFileAnswer(submissionId: string, questionKey: string) {
  const files = await db.attachment.findMany({ where: { submissionId, questionKey }, select: { id: true } });
  const fresh = await db.submission.findUniqueOrThrow({ where: { id: submissionId } });
  const answers = { ...(fresh.answers as Record<string, unknown>), [questionKey]: files.map((f) => f.id) } as Prisma.InputJsonValue;
  await db.submission.update({ where: { id: submissionId }, data: { answers, status: fresh.status === "PENDING" ? "IN_PROGRESS" : fresh.status } });
}

type Ctx = { params: Promise<{ token: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const a = await accessByToken((await ctx.params).token);
  if (!a) return NextResponse.json({ error: "Survey not found or closed" }, { status: 404 });
  if (!a.canFill) return NextResponse.json({ error: "This survey can't be edited" }, { status: 403 });
  const form = await req.formData();
  const file = form.get("file") as File | null;
  const questionKey = String(form.get("questionKey") ?? "");
  const q = allQuestions(a.sub.campaign.templateVersion.definition as unknown as TemplateDefinition).find((x) => x.key === questionKey && x.type === "file");
  if (!file || !q) return NextResponse.json({ error: "Invalid upload" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File is larger than 50 MB" }, { status: 413 });
  const ext = path.extname(file.name).slice(1).toLowerCase();
  if (q.accept?.length && !q.accept.includes(ext)) return NextResponse.json({ error: `Allowed file types: ${q.accept.join(", ")}` }, { status: 415 });
  if (!q.multiple) {
    const old = await db.attachment.findMany({ where: { submissionId: a.sub.id, questionKey } });
    for (const o of old) await deleteObject(o.storagePath);
    await db.attachment.deleteMany({ where: { submissionId: a.sub.id, questionKey } });
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const { storagePath, sha256 } = await putObject(a.sub.orgId, file.name, buf);
  const att = await db.attachment.create({ data: { submissionId: a.sub.id, questionKey, filename: file.name, mimeType: file.type || "application/octet-stream", size: file.size, sha256, storagePath } });
  await syncFileAnswer(a.sub.id, questionKey);
  after(() => processAttachment(att.id));
  return NextResponse.json({ attachment: attachmentView(att) });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const a = await accessByToken((await ctx.params).token);
  if (!a?.canFill) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const att = await db.attachment.findFirst({ where: { id, submissionId: a.sub.id } });
  if (!att) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await deleteObject(att.storagePath);
  await db.attachment.delete({ where: { id } });
  await syncFileAnswer(a.sub.id, att.questionKey);
  return NextResponse.json({ ok: true });
}
