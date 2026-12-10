import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { allQuestions, type TemplateDefinition } from "@/lib/types";
import { PageHeader, fmtDate } from "@/components/ui";
import { createTemplate } from "./actions";
import { GALLERY } from "@/lib/gallery";
import { ImportForm } from "./import-form";
import { GenerateForm } from "./generate-form";

export default async function TemplatesPage() {
  const user = await requireUser();
  const templates = await db.template.findMany({ where: { orgId: user.orgId }, orderBy: { updatedAt: "desc" }, include: { versions: { orderBy: { version: "desc" } } } });
  const manage = can(user.role, "framework.manage");
  return (
    <>
      <PageHeader title="Survey templates" subtitle="Dynamic forms with any input type, conditional questions, formulas and AI document extraction. Published versions are frozen so history stays comparable." />
      {manage && (
        <div data-tour="templates-new" className="mb-6 grid gap-4 lg:grid-cols-2">
          <GenerateForm />
          <form action={createTemplate} className="card space-y-3 p-4">
            <div className="font-hand text-2xl">New template</div>
            <input name="name" className="input" placeholder="e.g. Quarterly ESG questionnaire" required />
            <div className="grid gap-2 sm:grid-cols-2">
              {GALLERY.map((g, i) => (
                <label key={g.key} className="cursor-pointer rounded-xl border border-line bg-white p-2.5 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-mint/40">
                  <input type="radio" name="gallery" value={g.key} defaultChecked={i === 0} className="mr-1.5" /><b>{g.name}</b>
                  <div className="mt-0.5 text-xs text-stone-500">{g.description}</div>
                </label>
              ))}
            </div>
            <button className="btn-primary">Create</button>
          </form>
          <ImportForm />
        </div>
      )}
      <div data-tour="templates-list" className="grid gap-3 md:grid-cols-2">
        {templates.map((t) => {
          const latest = t.versions[0];
          const pub = t.versions.find((v) => v.published);
          const def = (latest?.definition ?? { sections: [], metrics: [] }) as unknown as TemplateDefinition;
          const qs = allQuestions(def);
          return (
            <Link key={t.id} href={`/templates/${t.id}`} className="card block p-4 hover:border-brand-500">
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium">{t.name}</div>
                <span className="badge bg-stone-100 text-stone-700">{pub ? `v${pub.version} published` : "draft"}</span>
              </div>
              {t.description && <p className="mt-1 text-sm text-stone-500">{t.description}</p>}
              <div className="mt-3 text-xs text-stone-500">{def.sections.length} sections · {qs.length} questions · {qs.filter((q) => q.extraction).length} with AI extraction · updated {fmtDate(t.updatedAt)}</div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
