import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import type { TemplateDefinition } from "@/lib/types";
import { Builder } from "@/components/builder";

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ imported?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const t = await db.template.findFirst({ where: { id, orgId: user.orgId }, include: { versions: { orderBy: { version: "desc" } } } });
  if (!t) notFound();
  const latest = t.versions[0];
  return (
    <>
      {(await searchParams).imported && <div className="card mb-4 border-brand-100 bg-brand-50 p-3 text-sm">Imported. Check the question types, then add AI extraction to any file questions and publish.</div>}
      <Builder
        templateId={t.id}
        initialName={t.name}
        initialDescription={t.description ?? ""}
        initial={latest.definition as unknown as TemplateDefinition}
        versions={t.versions.map((v) => ({ version: v.version, published: v.published, createdAt: v.createdAt.toISOString() }))}
        readOnly={!can(user.role, "framework.manage")}
      />
    </>
  );
}
