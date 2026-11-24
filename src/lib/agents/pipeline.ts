/**
 * Orchestrates the agents for one attachment:
 *   router -> specialist reader -> extraction agent -> verification agent -> prefill.
 * Prefill never overwrites a value the vendor typed themselves.
 */
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { getObject } from "../storage";
import { allQuestions, type TemplateDefinition } from "../types";
import { normalize } from "./readers";
import { extract } from "./extractor";
import { verify } from "./verify";

export async function processAttachment(attachmentId: string) {
  const att = await db.attachment.findUniqueOrThrow({
    where: { id: attachmentId },
    include: { submission: { include: { vendor: true, campaign: { include: { templateVersion: true } } } } },
  });
  const sub = att.submission;
  const def = sub.campaign.templateVersion.definition as unknown as TemplateDefinition;
  const question = allQuestions(def).find((q) => q.key === att.questionKey);
  const schema = question?.extraction;
  await db.attachment.update({ where: { id: att.id }, data: { status: "PROCESSING", error: null } });

  try {
    const data = await getObject(att.storagePath);
    const doc = await normalize(data, att.filename, att.mimeType);
    if (!schema || !schema.fields.length) {
      await db.attachment.update({ where: { id: att.id }, data: { status: "EXTRACTED", agent: doc.agent, summary: doc.text.slice(0, 280) || "Stored (no extraction schema).", checks: [] } });
      return;
    }
    const result = await extract(doc, schema, sub.vendor.name, { start: sub.periodStart, end: sub.periodEnd });

    const dups = await db.attachment.findMany({
      where: { sha256: att.sha256, id: { not: att.id }, submission: { orgId: sub.orgId } },
      include: { submission: { include: { vendor: true } } },
    });
    const prevSub = await db.submission.findFirst({
      where: { campaignId: sub.campaignId, vendorId: sub.vendorId, periodEnd: { lt: sub.periodStart } },
      orderBy: { periodEnd: "desc" },
    });
    const { checks, needsReview } = verify({
      result, schema, vendorName: sub.vendor.name, period: { start: sub.periodStart, end: sub.periodEnd },
      duplicateOf: dups.filter((d) => d.submissionId !== sub.id).map((d) => ({ submissionId: d.submissionId, periodKey: d.submission.periodKey, vendorName: d.submission.vendor.name })),
      previous: (prevSub?.answers as Record<string, unknown>) ?? {},
    });

    await db.attachment.update({
      where: { id: att.id },
      data: {
        status: "EXTRACTED", agent: doc.agent, summary: result.summary, documentType: result.documentType,
        extraction: { ...result, notes: doc.notes } as unknown as Prisma.InputJsonValue,
        checks: checks as unknown as Prisma.InputJsonValue,
        reviewStatus: needsReview ? "PENDING" : "ACCEPTED",
      },
    });

    // Prefill
    const fresh = await db.submission.findUniqueOrThrow({ where: { id: sub.id } });
    const answers = { ...(fresh.answers as Record<string, unknown>) };
    const meta = { ...(fresh.answerMeta as Record<string, { source: string }>) };
    const changes: Prisma.AnswerChangeCreateManyInput[] = [];
    for (const f of schema.fields) {
      if (!f.prefill) continue;
      const got = result.fields[f.key];
      if (!got || got.value === null) continue;
      const existing = answers[f.prefill];
      const vendorOwned = existing !== undefined && existing !== "" && meta[f.prefill]?.source !== "ai";
      if (vendorOwned) continue;
      changes.push({ submissionId: sub.id, questionKey: f.prefill, oldValue: (existing ?? null) as Prisma.InputJsonValue, newValue: got.value as Prisma.InputJsonValue, source: "ai" });
      answers[f.prefill] = got.value;
      meta[f.prefill] = { source: "ai", attachmentId: att.id, filename: att.filename, confidence: got.confidence, evidence: got.evidence } as never;
    }
    await db.$transaction([
      db.submission.update({ where: { id: sub.id }, data: { answers: answers as Prisma.InputJsonValue, answerMeta: meta as Prisma.InputJsonValue, status: fresh.status === "PENDING" ? "IN_PROGRESS" : fresh.status } }),
      db.answerChange.createMany({ data: changes }),
    ]);
  } catch (e) {
    await db.attachment.update({ where: { id: att.id }, data: { status: "FAILED", error: (e as Error).message } });
  }
}
