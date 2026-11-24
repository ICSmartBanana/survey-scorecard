"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { validateTemplate } from "@/lib/validate-template";
import { importQuestionnaire } from "@/lib/agents/template-import";
import { GALLERY } from "@/lib/gallery";
import type { TemplateDefinition, TemplateTranslation } from "@/lib/types";
import { generateTemplate, translateTemplate } from "@/lib/agents/template-generate";
import { normalizeLang } from "@/lib/i18n";

const BLANK: TemplateDefinition = { sections: [{ id: "s1", title: "Section 1", questions: [{ key: "question_1", label: "Your first question", type: "text" }] }], metrics: [] };

export async function createTemplate(form: FormData) {
  const u = await requireUser("framework.manage");
  const name = String(form.get("name") || "Untitled template");
  const g = GALLERY.find((x) => x.key === String(form.get("gallery")));
  const def = g?.definition ?? BLANK;
  const t = await db.template.create({ data: { orgId: u.orgId, name, description: g?.definition ? g.description : null } });
  await db.templateVersion.create({ data: { templateId: t.id, version: 1, definition: def as unknown as Prisma.InputJsonValue } });
  await audit(u.orgId, u.id, "template.created", "Template", t.id);
  redirect(`/templates/${t.id}`);
}

export async function importTemplate(_: unknown, form: FormData): Promise<{ error?: string }> {
  const u = await requireUser("framework.manage");
  const file = form.get("file") as File | null;
  if (!file || !file.size) return { error: "Choose a questionnaire file (docx, pdf, xlsx, image)." };
  let result;
  try {
    result = await importQuestionnaire(Buffer.from(await file.arrayBuffer()), file.name, file.type);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!result.definition.sections.some((s) => s.questions.length)) return { error: "No questions found in that document." };
  const t = await db.template.create({ data: { orgId: u.orgId, name: file.name.replace(/\.[^.]+$/, ""), description: `Imported from ${file.name} (${result.mode === "ai" ? "AI" : "basic"} import)` } });
  await db.templateVersion.create({ data: { templateId: t.id, version: 1, definition: result.definition as unknown as Prisma.InputJsonValue } });
  await audit(u.orgId, u.id, "template.imported", "Template", t.id, { file: file.name, mode: result.mode });
  redirect(`/templates/${t.id}?imported=1`);
}

/** Saves into the latest unpublished version, or starts a new version if the latest is published (versions in use are immutable). */
export async function saveTemplate(templateId: string, name: string, description: string, def: TemplateDefinition, publish: boolean): Promise<{ errors?: string[]; version?: number }> {
  const u = await requireUser("framework.manage");
  const t = await db.template.findFirstOrThrow({ where: { id: templateId, orgId: u.orgId }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
  const errors = validateTemplate(def);
  if (errors.length) return { errors };
  const latest = t.versions[0];
  let version: number;
  if (latest && !latest.published) {
    await db.templateVersion.update({ where: { id: latest.id }, data: { definition: def as unknown as Prisma.InputJsonValue, published: publish } });
    version = latest.version;
  } else {
    version = (latest?.version ?? 0) + 1;
    await db.templateVersion.create({ data: { templateId, version, definition: def as unknown as Prisma.InputJsonValue, published: publish } });
  }
  await db.template.update({ where: { id: templateId }, data: { name, description } });
  await audit(u.orgId, u.id, publish ? "template.published" : "template.saved", "Template", templateId, { version });
  revalidatePath(`/templates/${templateId}`);
  return { version };
}

export async function generateFromDescription(_: unknown, form: FormData): Promise<{ error?: string }> {
  const u = await requireUser("framework.manage");
  const brief = String(form.get("brief") ?? "").trim().slice(0, 4000);
  if (brief.length < 8) return { error: "Describe the survey in a sentence or two (who it's for and what you want to learn)." };
  const g = await generateTemplate(brief);
  const errors = validateTemplate(g.definition);
  if (errors.length) return { error: `Could not build a valid template: ${errors[0]}` };
  const t = await db.template.create({ data: { orgId: u.orgId, name: g.name, description: g.description || null } });
  await db.templateVersion.create({ data: { templateId: t.id, version: 1, definition: g.definition as unknown as Prisma.InputJsonValue } });
  await audit(u.orgId, u.id, "template.generated", "Template", t.id, { mode: g.mode, brief: brief.slice(0, 500) });
  redirect(`/templates/${t.id}?generated=${g.mode}`);
}

/** Builder "Translate with AI": returns the translation for one language (copy of the base text without AI). */
export async function translateDefinition(def: TemplateDefinition, lang: string): Promise<{ translation?: TemplateTranslation; mode?: "ai" | "copy"; note?: string; error?: string }> {
  await requireUser("framework.manage");
  const code = normalizeLang(lang);
  if (!code) return { error: "Invalid language code." };
  if (!def || !Array.isArray(def.sections)) return { error: "Invalid template." };
  return translateTemplate(def, code, def.translations?.[code]);
}
