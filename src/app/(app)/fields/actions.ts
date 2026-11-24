"use server";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { allQuestions, type TemplateDefinition } from "@/lib/types";
import { convert } from "@/lib/units";

const KEY = /^[a-z][a-z0-9_]*$/;
const list = (s: FormDataEntryValue | null) => String(s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export async function saveField(form: FormData) {
  const u = await requireUser("framework.manage");
  const key = String(form.get("key")).trim();
  if (!KEY.test(key)) throw new Error("Key must be lowercase letters, digits, underscores");
  const data = { label: String(form.get("label")).trim(), unit: String(form.get("unit") || "") || null, dataType: String(form.get("dataType") || "number"), description: String(form.get("description") || "") || null, synonyms: list(form.get("synonyms")) };
  await db.fieldDefinition.upsert({ where: { orgId_key: { orgId: u.orgId, key } }, create: { orgId: u.orgId, key, ...data }, update: data });
  await audit(u.orgId, u.id, "dictionary.field_saved", "FieldDefinition", key);
  revalidatePath("/fields");
}

export async function deleteField(form: FormData) {
  const u = await requireUser("framework.manage");
  await db.fieldDefinition.deleteMany({ where: { orgId: u.orgId, key: String(form.get("key")) } });
  revalidatePath("/fields");
}

/**
 * Teach the dictionary: "this label means that field". Adds the label as a synonym, and if the
 * attachment's submission has an empty question for that field, fills it (recorded as reviewer).
 */
export async function mapDiscovered(form: FormData) {
  const u = await requireUser("submissions.review");
  const label = String(form.get("label")).trim();
  const fieldKey = String(form.get("fieldKey"));
  const f = await db.fieldDefinition.findUnique({ where: { orgId_key: { orgId: u.orgId, key: fieldKey } } });
  if (!f || !label) return;
  const syn = new Set((f.synonyms as string[]) ?? []);
  syn.add(label.toLowerCase());
  await db.fieldDefinition.update({ where: { id: f.id }, data: { synonyms: [...syn] } });
  const attachmentId = String(form.get("attachmentId") || "");
  if (attachmentId) {
    const att = await db.attachment.findFirst({ where: { id: attachmentId, submission: { orgId: u.orgId } }, include: { submission: { include: { campaign: { include: { templateVersion: true } } } } } });
    if (att) {
      const sub = att.submission;
      const q = allQuestions(sub.campaign.templateVersion.definition as unknown as TemplateDefinition).find((x) => (x.field ?? x.key) === fieldKey && x.answeredBy !== "org");
      const answers = { ...(sub.answers as Record<string, unknown>) };
      if (q && (answers[q.key] === undefined || answers[q.key] === null || answers[q.key] === "")) {
        const raw = String(form.get("value") ?? "");
        let value: unknown = raw;
        if (q.type === "number") { const n = Number(raw.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/)?.[0]); const c = convert(n, String(form.get("unit") || "") || null, q.unit ?? f.unit); value = Number.isFinite(n) ? c ?? n : null; }
        if (value !== null) {
          await db.answerChange.create({ data: { submissionId: sub.id, questionKey: q.key, oldValue: (answers[q.key] ?? null) as Prisma.InputJsonValue, newValue: value as Prisma.InputJsonValue, source: "reviewer", actorId: u.id } });
          answers[q.key] = value;
          await db.submission.update({ where: { id: sub.id }, data: { answers: answers as Prisma.InputJsonValue, answerMeta: { ...(sub.answerMeta as object), [q.key]: { source: "reviewer" } } } });
        }
      }
      revalidatePath(`/reviews/${sub.id}`);
    }
  }
  await audit(u.orgId, u.id, "dictionary.synonym_learned", "FieldDefinition", fieldKey, { label });
  revalidatePath("/fields");
}

export async function addDiscoveredAsField(form: FormData) {
  const u = await requireUser("framework.manage");
  const label = String(form.get("label")).trim();
  let key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "field";
  if (/^[0-9]/.test(key)) key = `f_${key}`;
  await db.fieldDefinition.upsert({ where: { orgId_key: { orgId: u.orgId, key } }, create: { orgId: u.orgId, key, label, unit: String(form.get("unit") || "") || null, dataType: String(form.get("dataType") || "string"), synonyms: [label.toLowerCase()] }, update: {} });
  await audit(u.orgId, u.id, "dictionary.field_from_discovery", "FieldDefinition", key, { label });
  revalidatePath("/fields");
  const back = String(form.get("back") || "");
  if (back.startsWith("/reviews/")) revalidatePath(back);
}
