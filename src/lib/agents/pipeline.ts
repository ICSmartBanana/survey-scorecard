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
import { extract, type DictionaryEntry } from "./extractor";
import { convert } from "../units";
import { verify, integrityChecks } from "./verify";
import { documentForensics, type ForensicReport } from "./forensics";
import { fingerprint, findNearDuplicates, type Fingerprint, type NearDuplicate } from "./fingerprint";

const NEAR_DUP_CANDIDATES = 1000;

/** Text fingerprint of this document vs. the org's recent documents (other vendors or other periods). */
async function nearDuplicates(orgId: string, att: { id: string; sha256: string }, self: { vendorId: string | null; periodKey: string }, fp: Fingerprint | null): Promise<NearDuplicate[]> {
  if (!fp) return [];
  const rows = await db.attachment.findMany({
    where: { id: { not: att.id }, status: "EXTRACTED", submission: { orgId } },
    orderBy: { createdAt: "desc" }, take: NEAR_DUP_CANDIDATES,
    select: { id: true, sha256: true, extraction: true, submission: { select: { vendorId: true, periodKey: true, vendor: { select: { name: true } } } } },
  });
  return findNearDuplicates(fp, { sha256: att.sha256, ...self }, rows.map((r) => ({
    id: r.id, sha256: r.sha256, vendorId: r.submission.vendorId, vendorName: r.submission.vendor?.name ?? null, periodKey: r.submission.periodKey,
    fingerprint: (r.extraction as { fingerprint?: unknown } | null)?.fingerprint,
  })));
}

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
    // Integrity signals for reviewers: editing-tool metadata / incremental saves, and reused documents.
    const forensics: ForensicReport = await documentForensics(data, att.filename, att.mimeType).catch(() => ({ kind: "other" as const, signals: [] }));
    const fp = fingerprint(doc.text);
    const near = await nearDuplicates(sub.orgId, att, { vendorId: sub.vendorId, periodKey: sub.periodKey }, fp);
    if (!schema || !schema.fields.length) {
      const checks = integrityChecks({ forensics: forensics.signals, nearDuplicates: near });
      await db.attachment.update({
        where: { id: att.id },
        data: {
          status: "EXTRACTED", agent: doc.agent, summary: doc.text.slice(0, 280) || "Stored (no extraction schema).",
          extraction: { fingerprint: fp, forensics } as unknown as Prisma.InputJsonValue,
          checks: checks as unknown as Prisma.InputJsonValue,
          ...(checks.length ? { reviewStatus: "PENDING" } : {}),
        },
      });
      return;
    }
    // Enrich the schema from the org's data dictionary: units + synonyms of the questions each field fills.
    const dictionary: DictionaryEntry[] = (await db.fieldDefinition.findMany({ where: { orgId: sub.orgId } })).map((d) => ({ key: d.key, label: d.label, unit: d.unit, synonyms: (d.synonyms as string[]) ?? [] }));
    const byKey = new Map(dictionary.map((d) => [d.key, d]));
    const questions = allQuestions(def);
    const enriched = {
      ...schema,
      fields: schema.fields.map((f) => {
        const q = f.prefill ? questions.find((x) => x.key === f.prefill) : undefined;
        const d = byKey.get(q?.field ?? q?.key ?? f.key);
        return { ...f, unit: f.unit ?? q?.unit ?? d?.unit ?? undefined, synonyms: [...new Set([...(f.synonyms ?? []), ...(d?.synonyms ?? []), ...(d ? [d.label] : [])])] };
      }),
    };
    const result = await extract(doc, enriched, sub.vendor?.name ?? "the respondent", { start: sub.periodStart, end: sub.periodEnd }, dictionary);

    const dups = await db.attachment.findMany({
      where: { sha256: att.sha256, id: { not: att.id }, submission: { orgId: sub.orgId } },
      include: { submission: { include: { vendor: true } } },
    });
    const prevSub = await db.submission.findFirst({
      where: sub.vendorId ? { campaignId: sub.campaignId, vendorId: sub.vendorId, periodEnd: { lt: sub.periodStart } } : { id: "__none__" },
      orderBy: { periodEnd: "desc" },
    });
    const { checks, needsReview } = verify({
      result, schema: enriched, vendorName: sub.vendor?.name ?? "", period: { start: sub.periodStart, end: sub.periodEnd },
      duplicateOf: dups.filter((d) => d.submissionId !== sub.id).map((d) => ({ submissionId: d.submissionId, periodKey: d.submission.periodKey, vendorName: d.submission.vendor?.name ?? "a public respondent" })),
      previous: (prevSub?.answers as Record<string, unknown>) ?? {},
      forensics: forensics.signals, nearDuplicates: near,
    });

    await db.attachment.update({
      where: { id: att.id },
      data: {
        status: "EXTRACTED", agent: doc.agent, summary: result.summary, documentType: result.documentType,
        extraction: { ...result, notes: doc.notes, fingerprint: fp, forensics } as unknown as Prisma.InputJsonValue,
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
    // Beyond the schema: discovered facts whose dictionary field matches an unanswered question fill it too.
    for (const d of result.discovered ?? []) {
      if (!d.suggestedField) continue;
      const q = questions.find((x) => (x.field ?? x.key) === d.suggestedField && x.answeredBy !== "org" && ["number", "text", "date", "slider"].includes(x.type));
      if (!q) continue;
      const existing = answers[q.key];
      if (existing !== undefined && existing !== null && existing !== "") continue;
      let value: unknown = d.value;
      if (q.type === "number" || q.type === "slider") {
        const n = Number(String(d.value).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/)?.[0]);
        if (!Number.isFinite(n)) continue;
        const target = q.unit ?? byKey.get(d.suggestedField)?.unit;
        const c = target && d.unit ? convert(n, d.unit, target) : n;
        if (c === null) continue;
        value = c;
      }
      changes.push({ submissionId: sub.id, questionKey: q.key, oldValue: (existing ?? null) as Prisma.InputJsonValue, newValue: value as Prisma.InputJsonValue, source: "ai" });
      answers[q.key] = value;
      meta[q.key] = { source: "ai", attachmentId: att.id, filename: att.filename, confidence: 0.6, evidence: d.evidence, discovered: true } as never;
    }
    await db.$transaction([
      db.submission.update({ where: { id: sub.id }, data: { answers: answers as Prisma.InputJsonValue, answerMeta: meta as Prisma.InputJsonValue, status: fresh.status === "PENDING" ? "IN_PROGRESS" : fresh.status } }),
      db.answerChange.createMany({ data: changes }),
    ]);
  } catch (e) {
    await db.attachment.update({ where: { id: att.id }, data: { status: "FAILED", error: (e as Error).message } });
  }
}
