"use client";
import { useActionState, useState } from "react";
import { saveParameter } from "./actions";

type Init = { key?: string; name?: string; unit?: string | null; weight?: number; expression?: string; groupId?: string | null; scoring?: Record<string, unknown> };

export function ParamForm({ groups, init, fields }: { groups: { id: string; name: string }[]; init?: Init; fields: string[] }) {
  const [state, action, pending] = useActionState(saveParameter, {});
  const sc = (init?.scoring ?? { method: "linear", min: 0, max: 100, higherIsBetter: true }) as Record<string, unknown>;
  const [method, setMethod] = useState(String(sc.method));
  const bands = Array.isArray(sc.bands) ? (sc.bands as { gte: number; score: number }[]).map((b) => `${b.gte}:${b.score}`).join(", ") : "95:100, 90:75, 0:20";
  return (
    <form action={action} className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div><label className="label">Key</label><input name="key" defaultValue={init?.key} readOnly={!!init?.key} className="input" placeholder="renewable_share" required /></div>
      <div><label className="label">Name</label><input name="name" defaultValue={init?.name} className="input" required /></div>
      <div><label className="label">Group</label>
        <select name="groupId" defaultValue={init?.groupId ?? ""} className="input"><option value="">(top level)</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">Weight</label><input name="weight" type="number" step="any" defaultValue={init?.weight ?? 1} className="input" /></div>
        <div><label className="label">Unit</label><input name="unit" defaultValue={init?.unit ?? ""} className="input" /></div>
      </div>
      <div className="col-span-2 md:col-span-4">
        <label className="label">Raw value formula</label>
        <input name="expression" defaultValue={init?.expression} className="input font-mono" placeholder="renewable_kwh / electricity_kwh * 100" required list="fields" />
        <datalist id="fields">{fields.map((f) => <option key={f} value={f} />)}</datalist>
        <p className="mt-1 text-xs text-stone-500">Use question keys and metrics, <code>prev.&lt;key&gt;</code> for last period, <code>period.days</code>, and functions like <code>if()</code>, <code>score(q)</code>, <code>pct_change(a,b)</code>, <code>contains(list,&apos;x&apos;)</code>.</p>
      </div>
      <div><label className="label">Scoring</label>
        <select name="method" value={method} onChange={(e) => setMethod(e.target.value)} className="input">
          <option value="linear">Linear between min and max</option><option value="bands">Threshold bands</option><option value="formula">Custom formula</option>
        </select></div>
      {method === "linear" && <>
        <div><label className="label">Min (score 0)</label><input name="min" type="number" step="any" defaultValue={Number(sc.min ?? 0)} className="input" /></div>
        <div><label className="label">Max (score 100)</label><input name="max" type="number" step="any" defaultValue={Number(sc.max ?? 100)} className="input" /></div>
      </>}
      {method === "bands" && <div className="col-span-2"><label className="label">Bands (value:score)</label><input name="bands" defaultValue={bands} className="input font-mono" /></div>}
      {method === "formula" && <div className="col-span-2"><label className="label">Score formula (value → 0-100)</label><input name="scoreExpression" defaultValue={String(sc.expression ?? "value")} className="input font-mono" /></div>}
      {method !== "formula" && <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="higherIsBetter" defaultChecked={sc.higherIsBetter !== false} /> Higher is better</label>}
      <div className="col-span-2 flex items-center gap-3 md:col-span-4">
        <button className="btn-primary" disabled={pending}>{init?.key ? "Save changes" : "Add parameter"}</button>
        {state.error && <span className="text-sm text-red-700">{state.error}</span>}
        {state.ok && <span className="text-sm text-emerald-700">Saved. New scores use it; re-score history from a submission page.</span>}
      </div>
    </form>
  );
}
