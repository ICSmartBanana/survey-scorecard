"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { allQuestions, type Question, type TemplateDefinition } from "@/lib/types";
import { isVisible } from "@/lib/validate-template";
import { evaluate } from "@/lib/formula";

export interface AttachmentView {
  id: string; questionKey: string; filename: string; status: string; agent?: string | null; summary?: string | null;
  documentType?: string | null; extraction?: { fields?: Record<string, { value: unknown; confidence: number; evidence: string | null }> } | null;
  checks?: { code: string; level: "pass" | "warn" | "fail"; message: string }[] | null; error?: string | null;
}
type Meta = Record<string, { source: string; filename?: string; confidence?: number; evidence?: string | null }>;

export function SurveyForm(p: {
  mode: "preview" | "live"; token?: string; definition: TemplateDefinition;
  initialAnswers: Record<string, unknown>; initialMeta: Meta; attachments: AttachmentView[];
  readOnly?: boolean; canSubmit?: boolean; status?: string;
}) {
  const [answers, setAnswers] = useState<Record<string, unknown>>(p.initialAnswers);
  const [meta, setMeta] = useState<Meta>(p.initialMeta);
  const [atts, setAtts] = useState<AttachmentView[]>(p.attachments);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [submitted, setSubmitted] = useState(p.status === "SUBMITTED" || p.status === "APPROVED");
  const [submitMsg, setSubmitMsg] = useState("");
  const dirty = useRef<Set<string>>(new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<unknown> | null>(null);
  const live = p.mode === "live" && p.token;
  const ro = !!p.readOnly || submitted;

  const flush = useCallback(async () => {
    if (inflight.current) await inflight.current; // never let a submit overtake a save
    if (!live || !dirty.current.size) return;
    const keys = [...dirty.current];
    dirty.current.clear();
    setSaveState("saving");
    const req = fetch(`/api/s/${p.token}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers: Object.fromEntries(keys.map((k) => [k, answers[k] ?? null])) }) });
    inflight.current = req;
    try {
      const res = await req;
      setSaveState(res.ok ? "saved" : "error");
      if (!res.ok) keys.forEach((k) => dirty.current.add(k));
    } catch {
      setSaveState("error");
      keys.forEach((k) => dirty.current.add(k));
    } finally {
      if (inflight.current === req) inflight.current = null;
    }
  }, [answers, live, p.token]);

  useEffect(() => {
    if (!dirty.current.size) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [answers, flush]);

  const setAnswer = (k: string, v: unknown) => {
    setAnswers((a) => ({ ...a, [k]: v }));
    setMeta((m) => ({ ...m, [k]: { source: "vendor" } }));
    setErrors((e) => { const c = { ...e }; delete c[k]; return c; });
    dirty.current.add(k);
  };

  // Poll while agents are working, then merge AI prefills that the vendor hasn't overridden.
  const busy = atts.some((a) => a.status === "UPLOADED" || a.status === "PROCESSING");
  useEffect(() => {
    if (!live || !busy) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/s/${p.token}/state`);
      if (!r.ok) return;
      const s = (await r.json()) as { attachments: AttachmentView[]; answers: Record<string, unknown>; meta: Meta };
      setAtts(s.attachments);
      setAnswers((cur) => {
        const next = { ...cur };
        for (const [k, m] of Object.entries(s.meta)) if (m.source === "ai" && !dirty.current.has(k) && meta[k]?.source !== "vendor") next[k] = s.answers[k];
        return next;
      });
      setMeta((cur) => {
        const next = { ...cur };
        for (const [k, m] of Object.entries(s.meta)) if (m.source === "ai" && cur[k]?.source !== "vendor") next[k] = m;
        return next;
      });
    }, 2000);
    return () => clearInterval(t);
  }, [busy, live, p.token, meta]);

  const upload = async (q: Question, files: FileList | null) => {
    if (!files?.length) return;
    if (!live) { alert("Uploads work in the live survey, not in preview."); return; }
    for (const f of Array.from(files)) {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("questionKey", q.key);
      const r = await fetch(`/api/s/${p.token}/upload`, { method: "POST", body: fd });
      const body = await r.json();
      if (!r.ok) { setErrors((e) => ({ ...e, [q.key]: body.error ?? "Upload failed" })); continue; }
      setAtts((a) => [...a, body.attachment]);
    }
  };

  const removeAtt = async (id: string) => {
    if (!live) return;
    const r = await fetch(`/api/s/${p.token}/upload?id=${id}`, { method: "DELETE" });
    if (r.ok) setAtts((a) => a.filter((x) => x.id !== id));
  };

  const submit = async () => {
    if (timer.current) clearTimeout(timer.current);
    await flush();
    const r = await fetch(`/api/s/${p.token}/submit`, { method: "POST" });
    const body = await r.json();
    if (!r.ok) { setErrors(body.errors ?? {}); setSubmitMsg(body.error ?? "Please fix the highlighted questions."); return; }
    setSubmitted(true);
    setSubmitMsg("Submitted. Thank you — the requesting team has been notified.");
  };

  const extractionQs = allQuestions(p.definition).filter((q) => q.type === "file" && q.extraction && isVisible(q, answers));
  const attsFor = (k: string) => atts.filter((a) => a.questionKey === k);

  return (
    <div className="space-y-6">
      {extractionQs.length > 0 && !ro && (
        <section className="card border-brand-100 p-4">
          <h2 className="text-3xl">Start with your documents</h2>
          <p className="mb-3 text-sm text-stone-500">Upload these and we&apos;ll read them and pre-fill the form. You can review and change every value before submitting.</p>
          <div className="grid gap-3 md:grid-cols-2">
            {extractionQs.map((q) => (
              <DropZone key={q.key} q={q} onFiles={(f) => upload(q, f)} count={attsFor(q.key).length} />
            ))}
          </div>
        </section>
      )}

      {p.definition.sections.map((s) => {
        const qs = s.questions.filter((q) => isVisible(q, answers));
        if (!qs.length) return null;
        return (
          <section key={s.id} className="card p-4 md:p-6">
            <h2 className="text-3xl">{s.title}</h2>
            {s.description && <p className="mt-1 text-sm text-stone-500">{s.description}</p>}
            <div className="mt-4 space-y-5">
              {qs.map((q) => (
                <div key={q.key} id={`q-${q.key}`}>
                  <label className="mb-1 block text-sm font-medium">{q.label}{q.required && <span className="text-red-600"> *</span>}{q.unit && <span className="font-normal text-stone-500"> ({q.unit})</span>}</label>
                  {q.help && <p className="mb-1.5 text-xs text-stone-500">{q.help}</p>}
                  {q.type === "file" ? (
                    <div className="space-y-2">
                      {!ro && <input type="file" multiple={q.multiple} accept={q.accept?.map((a) => `.${a}`).join(",")} onChange={(e) => { upload(q, e.target.files); e.target.value = ""; }} className="block text-sm" />}
                      {attsFor(q.key).map((a) => <AttachmentCard key={a.id} a={a} token={p.token} onRemove={ro ? undefined : () => removeAtt(a.id)} />)}
                    </div>
                  ) : (
                    <Field q={q} value={answers[q.key]} onChange={(v) => setAnswer(q.key, v)} readOnly={ro} answers={answers} />
                  )}
                  {meta[q.key]?.source === "ai" && (
                    <p className="mt-1 text-xs text-brand-700">✦ Pre-filled from {meta[q.key].filename ?? "your document"}{meta[q.key].confidence !== undefined && ` · ${Math.round((meta[q.key].confidence ?? 0) * 100)}% confidence`}{meta[q.key].evidence && <span className="text-stone-500"> · “{meta[q.key].evidence}”</span>}</p>
                  )}
                  {errors[q.key] && <p className="mt-1 text-xs text-red-700">{errors[q.key]}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {p.mode === "live" && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/90 px-4 py-3 backdrop-blur">
          <span className="text-xs text-stone-500">{busy ? "Reading your documents…" : saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : saveState === "error" ? "Couldn't save — check your connection" : "Changes save automatically"}</span>
          <div className="flex items-center gap-3">
            {submitMsg && <span className={`text-sm ${submitted ? "text-emerald-700" : "text-red-700"}`}>{submitMsg}</span>}
            {!ro && p.canSubmit !== false && <button className="btn-primary" onClick={submit} disabled={busy}>Submit</button>}
            {!ro && p.canSubmit === false && <span className="text-xs text-stone-500">A vendor admin submits this survey.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function DropZone({ q, onFiles, count }: { q: Question; onFiles: (f: FileList | null) => void; count: number }) {
  const [over, setOver] = useState(false);
  return (
    <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files); }}
      className={`flex cursor-pointer flex-col rounded-xl border-2 border-dashed p-4 text-sm transition ${over ? "border-brand-500 bg-brand-50" : "border-stone-300 hover:border-brand-500"}`}>
      <span className="font-medium">{q.extraction?.documentType || q.label}</span>
      <span className="text-xs text-stone-500">{q.accept?.join(", ").toUpperCase() || "Any file"} · drop here or click{count ? ` · ${count} uploaded` : ""}</span>
      <input type="file" className="hidden" multiple={q.multiple} accept={q.accept?.map((a) => `.${a}`).join(",")} onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
    </label>
  );
}

export function AttachmentCard({ a, token, onRemove, href }: { a: AttachmentView; token?: string; onRemove?: () => void; href?: string }) {
  const fields = a.extraction?.fields ? Object.entries(a.extraction.fields) : [];
  const issues = (a.checks ?? []).filter((c) => c.level !== "pass");
  const link = href ?? (token ? `/api/s/${token}/file/${a.id}` : undefined);
  return (
    <div className="rounded-xl border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 truncate font-medium">{link ? <a href={link} target="_blank" className="hover:underline">{a.filename}</a> : a.filename}</div>
        <div className="flex items-center gap-2 text-xs">
          <span className={`badge ${a.status === "FAILED" ? "bg-red-100 text-red-800" : a.status === "EXTRACTED" ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800"}`}>
            {a.status === "PROCESSING" || a.status === "UPLOADED" ? "reading…" : a.status.toLowerCase()}{a.agent ? ` · ${a.agent} agent` : ""}
          </span>
          {onRemove && <button onClick={onRemove} className="text-stone-400 hover:text-red-600" aria-label="Remove file">×</button>}
        </div>
      </div>
      {a.error && <p className="mt-1 text-xs text-red-700">{a.error}</p>}
      {a.summary && <p className="mt-1.5 text-xs text-stone-600">{a.summary}</p>}
      {fields.length > 0 && (
        <div className="mt-2 overflow-x-auto"><table className="w-full text-xs">
          <tbody>{fields.map(([k, f]) => (
            <tr key={k} className="border-t border-line/60"><td className="py-1 pr-2 text-stone-500">{k}</td><td className="py-1 pr-2 font-medium">{f.value === null ? <span className="text-stone-400">not found</span> : String(f.value)}</td>
              <td className={`py-1 text-right tabular-nums ${f.confidence < 0.7 ? "text-amber-700" : "text-stone-500"}`}>{Math.round(f.confidence * 100)}%</td></tr>
          ))}</tbody>
        </table></div>
      )}
      {issues.length > 0 && (
        <ul className="mt-2 space-y-1">{issues.map((c, i) => (
          <li key={i} className={`rounded px-2 py-1 text-xs ${c.level === "fail" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800"}`}>{c.message}</li>
        ))}</ul>
      )}
    </div>
  );
}

function Field({ q, value, onChange, readOnly, answers }: { q: Question; value: unknown; onChange: (v: unknown) => void; readOnly: boolean; answers: Record<string, unknown> }) {
  const str = value === undefined || value === null ? "" : String(value);
  switch (q.type) {
    case "textarea": return <textarea className="input" rows={4} value={str} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />;
    case "number": return <input className="input max-w-xs" type="number" step="any" min={q.min} max={q.max} value={str} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} disabled={readOnly} />;
    case "email": case "url": case "date": return <input className="input max-w-sm" type={q.type} value={str} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />;
    case "daterange": {
      const r = (value as { start?: string; end?: string }) ?? {};
      return <div className="flex items-center gap-2"><input type="date" className="input max-w-[11rem]" value={r.start ?? ""} onChange={(e) => onChange({ ...r, start: e.target.value })} disabled={readOnly} /><span className="text-stone-400">to</span><input type="date" className="input max-w-[11rem]" value={r.end ?? ""} onChange={(e) => onChange({ ...r, end: e.target.value })} disabled={readOnly} /></div>;
    }
    case "select": return <select className="input max-w-sm" value={str} onChange={(e) => onChange(e.target.value || null)} disabled={readOnly}><option value="">Select…</option>{q.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
    case "radio": return <div className="flex flex-wrap gap-4">{q.options?.map((o) => <label key={o.value} className="flex items-center gap-1.5 text-sm"><input type="radio" name={q.key} checked={value === o.value} onChange={() => onChange(o.value)} disabled={readOnly} />{o.label}</label>)}</div>;
    case "checkbox": {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      return <div className="flex flex-wrap gap-4">{q.options?.map((o) => <label key={o.value} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={arr.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...arr, o.value] : arr.filter((x) => x !== o.value))} disabled={readOnly} />{o.label}</label>)}</div>;
    }
    case "boolean": return <div className="flex gap-4">{[["Yes", true], ["No", false]].map(([l, v]) => <label key={String(l)} className="flex items-center gap-1.5 text-sm"><input type="radio" name={q.key} checked={value === v} onChange={() => onChange(v)} disabled={readOnly} />{String(l)}</label>)}</div>;
    case "rating": return <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} disabled={readOnly} onClick={() => onChange(n)} className={`h-9 w-9 rounded-xl border text-sm ${Number(value) === n ? "border-brand-600 bg-brand-600 text-white" : "border-stone-300 bg-white"}`}>{n}</button>)}</div>;
    case "computed": return <ComputedValue q={q} answers={answers} />;
    default: return <input className="input" value={str} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />;
  }
}

function ComputedValue({ q, answers }: { q: Question; answers: Record<string, unknown> }) {
  let v: unknown = "—";
  try {
    const r = evaluate(q.expression ?? "", answers);
    v = typeof r === "number" ? (Number.isFinite(r) ? +r.toFixed(3) : "—") : String(r ?? "—");
  } catch { v = "—"; }
  return <div className="text-sm font-medium tabular-nums">{String(v)}</div>;
}
