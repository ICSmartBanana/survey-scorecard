import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { allQuestions, type Question, type TemplateDefinition } from "@/lib/types";
import { Builder } from "@/components/builder";

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ imported?: string; generated?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const t = await db.template.findFirst({ where: { id, orgId: user.orgId }, include: { versions: { orderBy: { version: "desc" } } } });
  if (!t) notFound();
  const latest = t.versions[0];
  // Question library: every question from the org's other templates (latest version of each).
  const others = await db.template.findMany({ where: { orgId: user.orgId, id: { not: t.id } }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
  const library: { from: string; question: Question }[] = others.flatMap((o) => o.versions[0] ? allQuestions(o.versions[0].definition as unknown as TemplateDefinition).map((question) => ({ from: o.name, question })) : []);
  const dictionary = await db.fieldDefinition.findMany({ where: { orgId: user.orgId }, orderBy: { label: "asc" }, select: { key: true, label: true, unit: true } });
  const sp = await searchParams;
  return (
    <>
      {sp.generated && <div className="card mb-4 border-brand-100 bg-brand-50 p-3 text-sm">{sp.generated === "ai" ? "Generated with AI." : "AI is not available, so a basic template was built from the keywords in your description."} Review the questions, adjust anything you need, then publish.</div>}
      {sp.imported && <div className="card mb-4 border-brand-100 bg-brand-50 p-3 text-sm">Imported. Check the question types, then add AI extraction to any file questions and publish.</div>}
      <Builder
        templateId={t.id}
        initialName={t.name}
        initialDescription={t.description ?? ""}
        initial={latest.definition as unknown as TemplateDefinition}
        versions={t.versions.map((v) => ({ version: v.version, published: v.published, createdAt: v.createdAt.toISOString() }))}
        readOnly={!can(user.role, "framework.manage")}
        library={library}
        dictionary={dictionary}
      />
    </>
  );
}
