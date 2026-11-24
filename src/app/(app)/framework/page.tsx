import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { allQuestions, type TemplateDefinition, type Scoring } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import { saveGroup, deleteGroup, deleteParameter } from "./actions";
import { ParamForm } from "./param-form";

function describe(s: Scoring) {
  if (s.method === "linear") return `linear ${s.min} → ${s.max}${s.higherIsBetter ? "" : " (lower is better)"}`;
  if (s.method === "bands") return `bands ${s.bands.map((b) => `${s.higherIsBetter === false ? "≤" : "≥"}${b.gte}:${b.score}`).join(" ")}`;
  return `formula ${s.expression}`;
}

export default async function FrameworkPage() {
  const user = await requireUser();
  const manage = can(user.role, "framework.manage");
  const [groups, params, versions] = await Promise.all([
    db.parameterGroup.findMany({ where: { orgId: user.orgId }, orderBy: { key: "asc" } }),
    db.parameter.findMany({ where: { orgId: user.orgId }, orderBy: { key: "asc" } }),
    db.templateVersion.findMany({ where: { template: { orgId: user.orgId } }, select: { definition: true } }),
  ]);
  const fields = new Set<string>();
  for (const v of versions) {
    const d = v.definition as unknown as TemplateDefinition;
    allQuestions(d).forEach((q) => fields.add(q.key));
    d.metrics.forEach((m) => fields.add(m.key));
  }
  const roots = groups.filter((g) => !g.parentId);
  const childrenOf = (id: string) => groups.filter((g) => g.parentId === id);
  const renderGroup = (g: (typeof groups)[number], depth: number): React.ReactNode => (
    <div key={g.id} style={{ marginLeft: depth * 20 }} className="mb-3">
      <div className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-2">
        <div><span className="font-medium">{g.name}</span> <span className="text-xs text-zinc-500">({g.key}) · weight {g.weight}</span></div>
        {manage && <form action={deleteGroup}><input type="hidden" name="id" value={g.id} /><button className="text-xs text-red-600 hover:underline">remove</button></form>}
      </div>
      {params.filter((p) => p.groupId === g.id).map((p) => (
        <details key={p.id} className="ml-5 border-l border-zinc-200 pl-3">
          <summary className="cursor-pointer py-1.5 text-sm"><span className="font-medium">{p.name}</span> <span className="text-xs text-zinc-500">· w{p.weight} · <code>{p.expression}</code> · {describe(p.scoring as unknown as Scoring)}</span></summary>
          {manage && <div className="my-2 rounded-md border border-zinc-200 p-3"><ParamForm groups={groups} fields={[...fields]} init={{ ...p, scoring: p.scoring as Record<string, unknown> }} />
            <form action={deleteParameter} className="mt-2"><input type="hidden" name="id" value={p.id} /><button className="text-xs text-red-600 hover:underline">Delete parameter</button></form></div>}
        </details>
      ))}
      {childrenOf(g.id).map((c) => renderGroup(c, depth + 1))}
    </div>
  );
  const ungrouped = params.filter((p) => !p.groupId);
  return (
    <>
      <PageHeader title="Rating framework" subtitle="Parameters turn survey answers into 0–100 scores. Groups nest and are weighted; missing data is excluded and the remaining weights re-normalised." />
      <section className="card p-4">
        {roots.map((g) => renderGroup(g, 0))}
        {ungrouped.length > 0 && <div className="mt-2 text-sm"><div className="font-medium">Top-level parameters</div>{ungrouped.map((p) => <div key={p.id} className="ml-4 py-1">{p.name} <code className="text-xs">{p.expression}</code></div>)}</div>}
        {!groups.length && !params.length && <p className="text-sm text-zinc-500">No parameters yet.</p>}
      </section>
      {manage && (
        <div className="mt-6 grid gap-6">
          <section className="card p-4">
            <h2 className="mb-3 text-sm font-semibold">Add parameter</h2>
            <ParamForm groups={groups} fields={[...fields]} />
          </section>
          <section className="card p-4">
            <h2 className="mb-3 text-sm font-semibold">Add or update group</h2>
            <form action={saveGroup} className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <input name="key" className="input" placeholder="key e.g. social" required />
              <input name="name" className="input" placeholder="Name" required />
              <select name="parentId" className="input"><option value="">(top level)</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
              <input name="weight" type="number" step="any" defaultValue={1} className="input" />
              <button className="btn-secondary">Save group</button>
            </form>
          </section>
        </div>
      )}
      {fields.size > 0 && <p className="mt-6 text-xs text-zinc-500">Fields available in your templates: {[...fields].sort().map((f) => <code key={f} className="mr-1.5">{f}</code>)}</p>}
    </>
  );
}
