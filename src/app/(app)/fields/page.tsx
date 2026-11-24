import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { normLabel } from "@/lib/units";
import { matchDictionary, type Discovered } from "@/lib/agents/extractor";
import { PageHeader } from "@/components/ui";
import { saveField, deleteField, mapDiscovered, addDiscoveredAsField } from "./actions";

export default async function FieldsPage() {
  const u = await requireUser();
  const manage = can(u.role, "framework.manage");
  const fields = await db.fieldDefinition.findMany({ where: { orgId: u.orgId }, orderBy: { label: "asc" } });
  const dict = fields.map((f) => ({ key: f.key, label: f.label, unit: f.unit, synonyms: (f.synonyms as string[]) ?? [] }));
  // Aggregate facts the agents discovered across recent documents.
  const atts = await db.attachment.findMany({ where: { submission: { orgId: u.orgId }, status: "EXTRACTED" }, orderBy: { createdAt: "desc" }, take: 500, select: { extraction: true } });
  const agg = new Map<string, { label: string; count: number; samples: string[]; unit: string | null; mapped: string | null }>();
  for (const a of atts) {
    for (const d of ((a.extraction as { discovered?: Discovered[] } | null)?.discovered ?? [])) {
      const k = normLabel(d.label);
      if (!k) continue;
      const e = agg.get(k) ?? { label: d.label, count: 0, samples: [], unit: d.unit, mapped: matchDictionary(d.label, dict) };
      e.count++;
      if (e.samples.length < 3 && !e.samples.includes(d.value)) e.samples.push(d.value);
      agg.set(k, e);
    }
  }
  const discovered = [...agg.values()].sort((a, b) => b.count - a.count).slice(0, 60);
  return (
    <>
      <PageHeader title="Data dictionary" subtitle="One name for each piece of data, whatever documents and systems call it. Agents use the synonyms to match labels by meaning, and convert units automatically." />
      <section className="card mb-6 overflow-x-auto">
        <table className="table">
          <thead><tr><th>Field</th><th>Key</th><th>Unit</th><th>Also known as</th>{manage && <th />}</tr></thead>
          <tbody>{fields.map((f) => (
            <tr key={f.id}>
              <td className="font-semibold">{f.label}</td><td><code className="text-xs">{f.key}</code></td><td>{f.unit ?? "—"}</td>
              <td className="max-w-md text-xs text-stone-600">{((f.synonyms as string[]) ?? []).join(", ") || "—"}</td>
              {manage && <td className="whitespace-nowrap text-right">
                <details className="inline-block text-left"><summary className="cursor-pointer text-xs text-stone-500 hover:underline">edit</summary>
                  <form action={saveField} className="mt-2 w-80 space-y-1.5">
                    <input type="hidden" name="key" value={f.key} />
                    <input name="label" defaultValue={f.label} className="input py-1 text-xs" />
                    <input name="unit" defaultValue={f.unit ?? ""} placeholder="unit" className="input py-1 text-xs" />
                    <input type="hidden" name="dataType" value={f.dataType} />
                    <textarea name="synonyms" defaultValue={((f.synonyms as string[]) ?? []).join(", ")} rows={3} className="input py-1 text-xs" />
                    <button className="btn-secondary btn-sm">Save</button>
                  </form>
                </details>
                <form action={deleteField} className="ml-2 inline"><input type="hidden" name="key" value={f.key} /><button className="text-xs text-red-600 hover:underline">delete</button></form>
              </td>}
            </tr>
          ))}</tbody>
        </table>
        {manage && (
          <form action={saveField} className="grid gap-2 border-t border-line/60 p-4 md:grid-cols-6">
            <input name="key" placeholder="key e.g. water_m3" className="input" required />
            <input name="label" placeholder="Label" className="input" required />
            <input name="unit" placeholder="Unit (kWh, %, m3…)" className="input" />
            <select name="dataType" className="input"><option>number</option><option>string</option><option>date</option><option>boolean</option></select>
            <input name="synonyms" placeholder="Synonyms, comma separated" className="input md:col-span-1" />
            <button className="btn-primary">Add field</button>
          </form>
        )}
      </section>

      <section className="card overflow-x-auto">
        <h2 className="px-4 pt-4 text-3xl">Discovered in documents</h2>
        <p className="px-4 pb-3 text-sm text-stone-500">Facts the agents found that no template asked for, across your last {atts.length} documents. Frequent ones are good candidates for new parameters.</p>
        <table className="table">
          <thead><tr><th>Label on documents</th><th>Seen</th><th>Examples</th><th>Matches</th>{manage && <th />}</tr></thead>
          <tbody>{discovered.map((d) => (
            <tr key={d.label}>
              <td>{d.label}</td><td className="tabular-nums">{d.count}×</td><td className="text-xs text-stone-600">{d.samples.join(" · ")}</td>
              <td>{d.mapped ? <code className="text-xs">{d.mapped}</code> : <span className="text-xs text-stone-400">—</span>}</td>
              {manage && <td className="whitespace-nowrap text-right">
                {!d.mapped && <form action={addDiscoveredAsField} className="inline"><input type="hidden" name="label" value={d.label} /><input type="hidden" name="unit" value={d.unit ?? ""} /><input type="hidden" name="dataType" value={d.unit ? "number" : "string"} /><button className="btn-secondary btn-sm">Add as field</button></form>}
                <form action={mapDiscovered} className="ml-2 inline-flex gap-1">
                  <input type="hidden" name="label" value={d.label} />
                  <select name="fieldKey" className="input w-40 py-1 text-xs">{fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
                  <button className="btn-secondary btn-sm">Map</button>
                </form>
              </td>}
            </tr>
          ))}{!discovered.length && <tr><td colSpan={5} className="text-sm text-stone-500">Nothing yet — discovered facts appear as vendors upload documents.</td></tr>}</tbody>
        </table>
      </section>
    </>
  );
}
