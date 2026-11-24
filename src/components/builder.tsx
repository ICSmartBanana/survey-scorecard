"use client";
import { useState, useTransition } from "react";
import { saveTemplate, translateDefinition } from "@/app/(app)/templates/actions";
import { LANGUAGE_NAMES, baseLanguage, languageName, missingCount, normalizeLang, seedTranslation } from "@/lib/i18n";
import { QUESTION_TYPES, type ExtractionSchema, type Question, type QuestionType, type TemplateDefinition } from "@/lib/types";
import { SurveyForm } from "./survey-form";

const TYPE_LABEL: Record<QuestionType, string> = {
  text: "Short text", textarea: "Long text", number: "Number", email: "Email", url: "URL", date: "Date", daterange: "Date range",
  select: "Dropdown", radio: "Single choice", checkbox: "Multiple choice", boolean: "Yes / no toggle", rating: "Rating 1–5",
  file: "File upload (docs, images, video)", computed: "Calculated (formula)",
  matrix: "Matrix / Likert grid", ranking: "Ranking", slider: "Slider", nps: "Net Promoter Score (0–10)", time: "Time",
};
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);

export function Builder(p: {
  templateId: string; initialName: string; initialDescription: string; initial: TemplateDefinition;
  versions: { version: number; published: boolean; createdAt: string }[]; readOnly: boolean;
  library?: { from: string; question: Question }[];
  dictionary?: { key: string; label: string; unit?: string | null }[];
}) {
  const [def, setDef] = useState<TemplateDefinition>(() => structuredClone(p.initial));
  const [name, setName] = useState(p.initialName);
  const [description, setDescription] = useState(p.initialDescription);
  const [tab, setTab] = useState<"build" | "preview" | "json">("build");
  const [msg, setMsg] = useState<{ ok?: string; errors?: string[] }>({});
  const [pending, start] = useTransition();
  const [json, setJson] = useState("");

  const update = (fn: (d: TemplateDefinition) => void) => setDef((d) => { const c = structuredClone(d); fn(c); return c; });
  const allKeys = def.sections.flatMap((s) => s.questions.map((q) => q.key));
  const uniqueKey = (base: string) => { let k = slug(base) || "q"; let n = 2; while (allKeys.includes(k)) k = `${slug(base)}_${n++}`; return k; };
  const [libOpen, setLibOpen] = useState<number | null>(null);
  const [libQ, setLibQ] = useState("");

  const save = (publish: boolean) => start(async () => {
    const r = await saveTemplate(p.templateId, name, description, def, publish);
    setMsg(r.errors ? { errors: r.errors } : { ok: publish ? `Published v${r.version}. New survey schedules will use it.` : `Saved draft v${r.version}.` });
  });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={p.readOnly} className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} disabled={p.readOnly} placeholder="Description" className="w-full bg-transparent text-sm text-stone-500 outline-none" />
          <div className="mt-1 text-xs text-stone-400">Versions: {p.versions.map((v) => `v${v.version}${v.published ? " ✓" : ""}`).join(", ")}</div>
        </div>
        {!p.readOnly && (
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={() => save(false)} disabled={pending}>Save draft</button>
            <button className="btn-primary" onClick={() => save(true)} disabled={pending}>Publish</button>
          </div>
        )}
      </div>
      {msg.ok && <div className="card mb-4 border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg.ok}</div>}
      {msg.errors && <div className="card mb-4 border-red-200 bg-red-50 p-3 text-sm text-red-800"><b>Fix before saving:</b><ul className="ml-4 list-disc">{msg.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}

      <div className="mb-4 flex gap-1 border-b border-line">
        {(["build", "preview", "json"] as const).map((t) => (
          <button key={t} onClick={() => { setTab(t); if (t === "json") setJson(JSON.stringify(def, null, 2)); }} className={`-mb-px border-b-2 px-3 py-2 text-sm capitalize ${tab === t ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-stone-500"}`}>{t === "json" ? "JSON" : t}</button>
        ))}
      </div>

      {tab === "preview" && <SurveyForm mode="preview" definition={def} initialAnswers={{}} initialMeta={{}} attachments={[]} />}

      {tab === "json" && (
        <div>
          <textarea value={json} onChange={(e) => setJson(e.target.value)} rows={30} className="input font-mono text-xs" disabled={p.readOnly} />
          {!p.readOnly && <button className="btn-secondary mt-2" onClick={() => { try { setDef(JSON.parse(json)); setTab("build"); } catch (e) { setMsg({ errors: [(e as Error).message] }); } }}>Apply JSON</button>}
        </div>
      )}

      {tab === "build" && (
        <fieldset disabled={p.readOnly} className="space-y-6">
          <section className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
            <span className="font-hand text-2xl">Survey settings</span>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!def.settings?.paged} onChange={(e) => update((d) => { d.settings = { ...d.settings, paged: e.target.checked }; })} /> One section per page</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!def.settings?.showProgress} onChange={(e) => update((d) => { d.settings = { ...d.settings, showProgress: e.target.checked }; })} /> Progress bar</label>
            <input value={def.settings?.thankYou ?? ""} onChange={(e) => update((d) => { d.settings = { ...d.settings, thankYou: e.target.value || undefined }; })} className="input min-w-64 flex-1 py-1 text-xs" placeholder="Thank-you message shown after submitting" />
          </section>
          <LanguagesPanel def={def} update={update} onMessage={setMsg} />
          {def.sections.map((s, si) => (
            <section key={s.id} className="card p-4">
              <div className="mb-3 flex items-start gap-2">
                <div className="flex-1 space-y-1">
                  <input value={s.title} onChange={(e) => update((d) => { d.sections[si].title = e.target.value; })} className="input font-semibold" />
                  <input value={s.description ?? ""} onChange={(e) => update((d) => { d.sections[si].description = e.target.value || undefined; })} className="input text-sm" placeholder="Section description (optional)" />
                </div>
                <button className="btn-danger btn-sm" onClick={() => update((d) => { d.sections.splice(si, 1); })}>Remove section</button>
              </div>
              <div className="space-y-3">
                {s.questions.map((q, qi) => (
                  <QuestionEditor key={qi} q={q} allKeys={allKeys}
                    onChange={(nq) => update((d) => { d.sections[si].questions[qi] = nq; })}
                    onRemove={() => update((d) => { d.sections[si].questions.splice(qi, 1); })}
                    onMove={(dir) => update((d) => { const a = d.sections[si].questions; const j = qi + dir; if (j < 0 || j >= a.length) return; [a[qi], a[j]] = [a[j], a[qi]]; })}
                    onDuplicate={() => update((d) => { d.sections[si].questions.splice(qi + 1, 0, { ...structuredClone(q), key: uniqueKey(q.key) }); })}
                    dictionary={p.dictionary ?? []} />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-secondary btn-sm" onClick={() => update((d) => { d.sections[si].questions.push({ key: uniqueKey(`${s.title}_${d.sections[si].questions.length + 1}`), label: "New question", type: "text" }); })}>+ Add question</button>
                {(p.library?.length ?? 0) > 0 && <button className="btn-secondary btn-sm" onClick={() => setLibOpen(libOpen === si ? null : si)}>+ From question library</button>}
              </div>
              {libOpen === si && (
                <div className="mt-2 rounded-xl border border-line bg-white p-3">
                  <input value={libQ} onChange={(e) => setLibQ(e.target.value)} className="input mb-2 py-1 text-xs" placeholder="Search questions used in your other templates…" />
                  <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
                    {p.library!.filter((l) => !libQ || l.question.label.toLowerCase().includes(libQ.toLowerCase())).slice(0, 60).map((l, i) => (
                      <li key={i} className="flex items-center justify-between gap-2"><span>{l.question.label} <span className="text-xs text-stone-400">· {TYPE_LABEL[l.question.type]} · {l.from}</span></span>
                        <button className="btn-secondary btn-sm" onClick={() => update((d) => { d.sections[si].questions.push({ ...structuredClone(l.question), key: uniqueKey(l.question.key) }); })}>Add</button></li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ))}
          <button className="btn-secondary" onClick={() => update((d) => { d.sections.push({ id: `s${Date.now()}`, title: `Section ${d.sections.length + 1}`, questions: [] }); })}>+ Add section</button>

          <section className="card p-4">
            <h3 className="text-2xl">Calculated metrics</h3>
            <p className="mb-3 text-xs text-stone-500">Derived values available to the rating framework, e.g. <code>renewable_kwh / electricity_kwh * 100</code>. Metrics can reference each other; <code>prev.x</code> is last period&apos;s value.</p>
            {def.metrics.map((m, mi) => (
              <div key={mi} className="mb-2 grid grid-cols-12 gap-2">
                <input value={m.key} onChange={(e) => update((d) => { d.metrics[mi].key = slug(e.target.value); })} className="input col-span-3 font-mono text-xs" placeholder="key" />
                <input value={m.label ?? ""} onChange={(e) => update((d) => { d.metrics[mi].label = e.target.value; })} className="input col-span-3 text-xs" placeholder="Label" />
                <input value={m.expression} onChange={(e) => update((d) => { d.metrics[mi].expression = e.target.value; })} className="input col-span-5 font-mono text-xs" placeholder="formula" />
                <button className="btn-danger btn-sm col-span-1" onClick={() => update((d) => { d.metrics.splice(mi, 1); })}>×</button>
              </div>
            ))}
            <button className="btn-secondary btn-sm" onClick={() => update((d) => { d.metrics.push({ key: `metric_${d.metrics.length + 1}`, expression: "" }); })}>+ Add metric</button>
          </section>
        </fieldset>
      )}
    </div>
  );
}

function QuestionEditor({ q, allKeys, onChange, onRemove, onMove, onDuplicate, dictionary }: { q: Question; allKeys: string[]; onChange: (q: Question) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; onDuplicate: () => void; dictionary: { key: string; label: string; unit?: string | null }[] }) {
  const set = (patch: Partial<Question>) => onChange({ ...q, ...patch });
  const hasOptions = ["select", "radio", "checkbox", "ranking", "matrix"].includes(q.type);
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="grid grid-cols-12 gap-2">
        <input value={q.label} onChange={(e) => set({ label: e.target.value })} className="input col-span-12 md:col-span-5" placeholder="Question" />
        <input value={q.key} onChange={(e) => set({ key: slug(e.target.value) })} className="input col-span-6 font-mono text-xs md:col-span-3" title="Key used in formulas" />
        <select value={q.type} onChange={(e) => set({ type: e.target.value as QuestionType })} className="input col-span-6 md:col-span-3">
          {QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
        <div className="col-span-12 flex items-center justify-end gap-1 md:col-span-1">
          <button className="btn-secondary btn-sm" onClick={() => onMove(-1)} aria-label="Move up">↑</button>
          <button className="btn-secondary btn-sm" onClick={() => onMove(1)} aria-label="Move down">↓</button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-1"><input type="checkbox" checked={!!q.required} onChange={(e) => set({ required: e.target.checked || undefined })} /> Required</label>
        <input value={q.help ?? ""} onChange={(e) => set({ help: e.target.value || undefined })} className="input w-64 py-1 text-xs" placeholder="Help text" />
        <input value={q.showIf ?? ""} onChange={(e) => set({ showIf: e.target.value || undefined })} className="input w-56 py-1 font-mono text-xs" placeholder="Show if… e.g. has_policy == 'yes'" />
        {(q.type === "number" || q.type === "rating" || q.type === "slider") && <>
          <input type="number" value={q.min ?? ""} onChange={(e) => set({ min: e.target.value === "" ? undefined : Number(e.target.value) })} className="input w-20 py-1 text-xs" placeholder="min" />
          <input type="number" value={q.max ?? ""} onChange={(e) => set({ max: e.target.value === "" ? undefined : Number(e.target.value) })} className="input w-20 py-1 text-xs" placeholder="max" />
          <input value={q.unit ?? ""} onChange={(e) => set({ unit: e.target.value || undefined })} className="input w-20 py-1 text-xs" placeholder="unit" />
          {q.type === "slider" && <input type="number" value={q.step ?? ""} onChange={(e) => set({ step: e.target.value === "" ? undefined : Number(e.target.value) })} className="input w-20 py-1 text-xs" placeholder="step" />}
        </>}
        {["radio", "select", "checkbox"].includes(q.type) && <label className="flex items-center gap-1"><input type="checkbox" checked={!!q.allowOther} onChange={(e) => set({ allowOther: e.target.checked || undefined })} /> “Other” option</label>}
        {hasOptions && q.type !== "matrix" && <label className="flex items-center gap-1"><input type="checkbox" checked={!!q.randomize} onChange={(e) => set({ randomize: e.target.checked || undefined })} /> Randomize order</label>}
        {q.type === "computed" && <input value={q.expression ?? ""} onChange={(e) => set({ expression: e.target.value })} className="input w-80 py-1 font-mono text-xs" placeholder="formula, e.g. a + b" />}
        {q.type === "file" && <>
          <input value={(q.accept ?? []).join(", ")} onChange={(e) => set({ accept: e.target.value.split(",").map((s) => s.trim().replace(/^\./, "")).filter(Boolean) })} className="input w-56 py-1 text-xs" placeholder="pdf, jpg, docx, mp4" />
          <label className="flex items-center gap-1"><input type="checkbox" checked={!!q.multiple} onChange={(e) => set({ multiple: e.target.checked || undefined })} /> Multiple files</label>
        </>}
        <button className="ml-auto text-xs text-stone-500 hover:underline" onClick={onDuplicate}>Duplicate</button>
        <button className="text-xs text-red-600 hover:underline" onClick={onRemove}>Delete</button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1.5">Answered by
          <select value={q.answeredBy ?? "vendor"} onChange={(e) => set({ answeredBy: e.target.value === "org" ? "org" : undefined })} className="input w-56 py-1 text-xs">
            <option value="vendor">The vendor / respondent</option><option value="org">Our connected systems (auto-filled)</option>
          </select></label>
        {dictionary.length > 0 && <label className="flex items-center gap-1.5">Data field
          <select value={q.field ?? ""} onChange={(e) => set({ field: e.target.value || undefined })} className="input w-56 py-1 text-xs">
            <option value="">(same as key)</option>{dictionary.map((f) => <option key={f.key} value={f.key}>{f.label}{f.unit ? ` (${f.unit})` : ""}</option>)}
          </select></label>}
        {q.answeredBy === "org" && <input value={q.sourceHint ?? ""} onChange={(e) => set({ sourceHint: e.target.value || undefined })} className="input w-80 py-1 text-xs" placeholder="Hint for the data agent, e.g. “QMS: accepted parts this quarter”" />}
      </div>
      {q.type === "matrix" && (
        <div className="mt-2">
          <label className="label">Rows (statements) — one per line: <code>value | label</code></label>
          <textarea rows={Math.max(2, q.rows?.length ?? 2)} className="input font-mono text-xs"
            defaultValue={(q.rows ?? []).map((o) => [o.value, o.label].join(" | ")).join("\n")}
            onBlur={(e) => set({ rows: e.target.value.split("\n").map((l) => l.split("|").map((s) => s.trim())).filter((p) => p[0]).map(([value, label]) => ({ value: slug(value) || value, label: label || value })) })} />
        </div>
      )}
      {hasOptions && (
        <div className="mt-2">
          <label className="label">{q.type === "matrix" ? "Columns (scale)" : "Options"} — one per line: <code>value | label | score</code> (score optional, used by <code>score({q.key})</code>)</label>
          <textarea rows={Math.max(2, q.options?.length ?? 2)} className="input font-mono text-xs"
            defaultValue={(q.options ?? []).map((o) => [o.value, o.label, o.score].filter((x) => x !== undefined).join(" | ")).join("\n")}
            onBlur={(e) => set({ options: e.target.value.split("\n").map((l) => l.split("|").map((s) => s.trim())).filter((p) => p[0]).map(([value, label, score]) => ({ value: slug(value) || value, label: label || value, ...(score !== undefined && score !== "" ? { score: Number(score) } : {}) })) })} />
        </div>
      )}
      {q.type === "file" && <ExtractionEditor schema={q.extraction} allKeys={allKeys} onChange={(extraction) => set({ extraction })} />}
    </div>
  );
}

function ExtractionEditor({ schema, allKeys, onChange }: { schema?: ExtractionSchema; allKeys: string[]; onChange: (s?: ExtractionSchema) => void }) {
  if (!schema) return <button className="mt-2 text-xs font-medium text-brand-700 hover:underline" onClick={() => onChange({ documentType: "", fields: [{ key: "field_1", label: "", type: "string" }] })}>+ Extract data from this attachment with AI</button>;
  const s = schema;
  const set = (patch: Partial<ExtractionSchema>) => onChange({ ...s, ...patch });
  const v = s.verification ?? {};
  const setV = (patch: Partial<NonNullable<ExtractionSchema["verification"]>>) => set({ verification: { ...v, ...patch } });
  const fieldKeys = s.fields.map((f) => f.key);
  return (
    <div className="mt-3 rounded-xl bg-brand-50 p-3">
      <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wide text-brand-700">AI extraction schema</span><button className="text-xs text-red-600 hover:underline" onClick={() => onChange(undefined)}>Remove</button></div>
      <div className="grid gap-2 md:grid-cols-2">
        <input value={s.documentType ?? ""} onChange={(e) => set({ documentType: e.target.value })} className="input py-1 text-xs" placeholder="Expected document, e.g. Electricity bill" />
        <input value={s.instructions ?? ""} onChange={(e) => set({ instructions: e.target.value || undefined })} className="input py-1 text-xs" placeholder="Extra instructions for the agent (optional)" />
      </div>
      <table className="mt-2 w-full text-xs">
        <thead><tr className="text-left text-stone-500"><th className="py-1">Field key</th><th>What to extract</th><th>Type</th><th>Req.</th><th>Pre-fill question</th><th /></tr></thead>
        <tbody>{s.fields.map((f, i) => (
          <tr key={i}>
            <td className="pr-1"><input value={f.key} onChange={(e) => { const fields = [...s.fields]; fields[i] = { ...f, key: slug(e.target.value) }; set({ fields }); }} className="input py-1 font-mono text-xs" /></td>
            <td className="pr-1"><input value={f.label} onChange={(e) => { const fields = [...s.fields]; fields[i] = { ...f, label: e.target.value }; set({ fields }); }} className="input py-1 text-xs" placeholder="Units consumed in kWh" /></td>
            <td className="pr-1"><select value={f.type} onChange={(e) => { const fields = [...s.fields]; fields[i] = { ...f, type: e.target.value as typeof f.type }; set({ fields }); }} className="input py-1 text-xs">{["string", "number", "date", "boolean"].map((t) => <option key={t}>{t}</option>)}</select></td>
            <td className="pr-1 text-center"><input type="checkbox" checked={!!f.required} onChange={(e) => { const fields = [...s.fields]; fields[i] = { ...f, required: e.target.checked || undefined }; set({ fields }); }} /></td>
            <td className="pr-1"><select value={f.prefill ?? ""} onChange={(e) => { const fields = [...s.fields]; fields[i] = { ...f, prefill: e.target.value || undefined }; set({ fields }); }} className="input py-1 text-xs"><option value="">—</option>{allKeys.map((k) => <option key={k}>{k}</option>)}</select></td>
            <td><button className="text-red-600" onClick={() => set({ fields: s.fields.filter((_, j) => j !== i) })}>×</button></td>
          </tr>
        ))}</tbody>
      </table>
      <button className="mt-1 text-xs font-medium text-brand-700 hover:underline" onClick={() => set({ fields: [...s.fields, { key: `field_${s.fields.length + 1}`, label: "", type: "string" }] })}>+ field</button>
      <div className="mt-3 grid gap-2 md:grid-cols-4">
        <label className="text-xs">Period check field<select value={v.periodField ?? ""} onChange={(e) => setV({ periodField: e.target.value || undefined })} className="input py-1 text-xs"><option value="">—</option>{fieldKeys.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="text-xs">Company-name check field<select value={v.entityField ?? ""} onChange={(e) => setV({ entityField: e.target.value || undefined })} className="input py-1 text-xs"><option value="">—</option>{fieldKeys.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="text-xs">Flag change vs last period above %<input type="number" value={v.maxChangePct ?? ""} onChange={(e) => setV({ maxChangePct: e.target.value === "" ? undefined : Number(e.target.value) })} className="input py-1 text-xs" /></label>
        <label className="text-xs">Min. confidence (0–1)<input type="number" step="0.05" value={s.minConfidence ?? ""} onChange={(e) => set({ minConfidence: e.target.value === "" ? undefined : Number(e.target.value) })} className="input py-1 text-xs" placeholder="0.7" /></label>
      </div>
      <label className="mt-2 block text-xs">Consistency rules — one per line: <code>formula | message shown when false</code>
        <textarea rows={2} className="input mt-1 font-mono text-xs" defaultValue={(v.rules ?? []).map((r) => `${r.expression} | ${r.message}`).join("\n")}
          onBlur={(e) => setV({ rules: e.target.value.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p[0]).map(([expression, message]) => ({ expression, message: message || `Rule failed: ${expression}` })) })} />
      </label>
    </div>
  );
}

function LanguagesPanel({ def, update, onMessage }: { def: TemplateDefinition; update: (fn: (d: TemplateDefinition) => void) => void; onMessage: (m: { ok?: string; errors?: string[] }) => void }) {
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const base = baseLanguage(def);
  const langs = (def.languages ?? []).filter((l) => l !== base);
  const translate = async (lang: string) => {
    setBusy(lang);
    try {
      const r = await translateDefinition(def, lang);
      if (r.error || !r.translation) { onMessage({ errors: [r.error ?? "Translation failed."] }); return; }
      update((d) => { d.translations = { ...d.translations, [lang]: r.translation! }; });
      onMessage({ ok: r.mode === "ai" ? `Translated into ${languageName(lang)}. Check it in Preview (language switcher) and fine-tune in the JSON tab under translations.${lang}.` : r.note ?? `AI isn't available, so the base text was copied into translations.${lang} — edit it in the JSON tab.` });
    } catch (e) { onMessage({ errors: [(e as Error).message] }); } finally { setBusy(null); }
  };
  return (
    <section className="card p-4 text-sm" data-testid="languages-panel">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-hand text-2xl">Languages</span>
        <label className="flex items-center gap-1.5">Base language
          <select className="input w-auto py-1 text-xs" value={base} onChange={(e) => update((d) => { d.baseLanguage = e.target.value; d.languages = (d.languages ?? []).filter((l) => l !== e.target.value); })}>
            {Object.entries(LANGUAGE_NAMES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </label>
      </div>
      {langs.length > 0 && (
        <ul className="mb-2 space-y-1.5">{langs.map((l) => {
          const missing = missingCount(def, l);
          return (
            <li key={l} className="flex flex-wrap items-center gap-2">
              <span className="w-36 font-medium">{languageName(l)} <span className="text-xs text-stone-400">{l}</span></span>
              <span className={`badge ${missing ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{missing ? `${missing} untranslated` : "complete"}</span>
              <button type="button" className="btn-secondary btn-sm" disabled={busy !== null} onClick={() => translate(l)}>{busy === l ? "Translating…" : "Translate with AI"}</button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => update((d) => { d.translations = { ...d.translations, [l]: seedTranslation(d, d.translations?.[l]) }; })} title="Fill untranslated strings with the base text so you can edit them in the JSON tab">Copy base text</button>
              <button type="button" className="btn-danger btn-sm" onClick={() => update((d) => { d.languages = (d.languages ?? []).filter((x) => x !== l); if (d.translations) { delete d.translations[l]; if (!Object.keys(d.translations).length) delete d.translations; } if (!d.languages.length) delete d.languages; })}>Remove</button>
            </li>
          );
        })}</ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto py-1 text-xs" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Add a language">
          <option value="">Add a language…</option>
          {Object.entries(LANGUAGE_NAMES).filter(([c]) => c !== base && !langs.includes(c)).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select>
        <button type="button" className="btn-secondary btn-sm" disabled={!normalizeLang(adding)} onClick={() => { const c = normalizeLang(adding); if (!c) return; update((d) => { d.languages = [...new Set([...(d.languages ?? []), c])]; }); setAdding(""); }}>Add</button>
        <span className="text-xs text-stone-500">Respondents get a language switcher. Missing translations fall back to the base text; edit them in the JSON tab (<code>translations</code>).</span>
      </div>
    </section>
  );
}
