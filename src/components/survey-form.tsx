"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { allQuestions, OTHER, type Option, type Question, type TemplateDefinition } from "@/lib/types";
import { isVisible } from "@/lib/validate-template";
import { evaluate } from "@/lib/formula";
import { availableLanguages, languageName, localize, pickLanguage } from "@/lib/i18n";

export interface AttachmentView {
  id: string; questionKey: string; filename: string; status: string; agent?: string | null; summary?: string | null;
  documentType?: string | null; extraction?: { fields?: Record<string, { value: unknown; confidence: number; evidence: string | null }> } | null;
  checks?: { code: string; level: "pass" | "warn" | "fail"; message: string }[] | null; error?: string | null;
}
type Meta = Record<string, { source: string; filename?: string; confidence?: number; evidence?: string | null; connector?: string; connectorName?: string; owner?: "org" | "vendor" }>;

export function SurveyForm(p: {
  mode: "preview" | "live"; token?: string; definition: TemplateDefinition;
  initialAnswers: Record<string, unknown>; initialMeta: Meta; attachments: AttachmentView[];
  readOnly?: boolean; canSubmit?: boolean; status?: string;
  orgName?: string; seed?: string;
  /** Organization.settings.defaultLanguage; otherwise the browser language is used when the survey offers it. */
  defaultLanguage?: string | null;
  /** Names of the respondent's own active connected systems; shows "Fill from my connected systems". */
  vendorSystems?: string[];
}) {
  const langs = availableLanguages(p.definition);
  const [lang, setLang] = useState(() => pickLanguage(p.definition, { orgDefault: p.defaultLanguage }));
  const [langTouched, setLangTouched] = useState(false);
  useEffect(() => {
    if (p.defaultLanguage || langTouched || typeof navigator === "undefined") return;
    const browser = pickLanguage(p.definition, { browser: navigator.languages?.length ? navigator.languages : [navigator.language] });
    if (browser !== lang) setLang(browser);
  }, [p.definition, p.defaultLanguage, langTouched, lang]);
  const def = useMemo(() => localize(p.definition, lang), [p.definition, lang]);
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
  const [page, setPage] = useState(0);
  const settings = def.settings ?? {};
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

  // Supplier's own connected systems: run the vendor-scoped sync, then merge values the vendor hasn't typed.
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string; problems?: string[] } | null>(null);
  const fillFromSystems = async () => {
    if (!live) return;
    setSyncing(true); setSyncMsg(null);
    try {
      if (timer.current) clearTimeout(timer.current);
      await flush();
      const r = await fetch(`/api/s/${p.token}/sync`, { method: "POST" });
      const body = await r.json();
      if (!r.ok) { setSyncMsg({ ok: false, text: body.error ?? "Couldn't reach your systems." }); return; }
      const s = body as { filled: number; found: number; problems: string[]; answers: Record<string, unknown>; meta: Meta };
      const take = (k: string, m: Meta[string]) => m.source === "connector" && !dirty.current.has(k);
      setAnswers((cur) => {
        const next = { ...cur };
        for (const [k, m] of Object.entries(s.meta)) if (take(k, m) && !(meta[k]?.source === "vendor" && !isEmptyAnswer(cur[k]))) next[k] = s.answers[k];
        return next;
      });
      setMeta((cur) => {
        const next = { ...cur };
        for (const [k, m] of Object.entries(s.meta)) if (take(k, m) && cur[k]?.source !== "vendor") next[k] = m;
        return next;
      });
      setSyncMsg({
        ok: s.problems.length === 0 || s.found > 0,
        text: s.filled ? `Filled ${s.filled} answer${s.filled === 1 ? "" : "s"} from ${p.vendorSystems?.join(", ")}. Check them — you can still change anything.` : s.found ? "Your systems returned the same values that are already filled in." : "Nothing new to fill from your systems (answers you typed yourself are never overwritten).",
        problems: s.problems,
      });
    } catch {
      setSyncMsg({ ok: false, text: "Couldn't reach your systems — try again." });
    } finally { setSyncing(false); }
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
    if (!r.ok) {
      setErrors(body.errors ?? {});
      setSubmitMsg(body.error ?? "Please fix the highlighted questions.");
      const first = Object.keys(body.errors ?? {})[0];
      if (first && settings.paged) {
        const idx = def.sections.filter((sec) => sec.questions.some((q) => isVisible(q, answers))).findIndex((sec) => sec.questions.some((q) => q.key === first));
        if (idx >= 0) setPage(idx);
      }
      return;
    }
    setSubmitted(true);
    setSubmitMsg(settings.thankYou?.trim() || "Submitted. Thank you — the requesting team has been notified.");
  };

  const extractionQs = allQuestions(def).filter((q) => q.type === "file" && q.extraction && isVisible(q, answers));
  const attsFor = (k: string) => atts.filter((a) => a.questionKey === k);

  return (
    <div className="space-y-6" lang={lang}>
      {langs.length > 0 && (
        <div className="flex justify-end">
          <label className="flex items-center gap-2 text-sm text-stone-600">
            <span aria-hidden>🌐</span><span className="sr-only">Language</span>
            <select data-testid="survey-language" className="input w-auto py-1" value={lang} onChange={(e) => { setLang(e.target.value); setLangTouched(true); }}>
              {langs.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
            </select>
          </label>
        </div>
      )}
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

      {!!p.vendorSystems?.length && !ro && (
        <section className="card flex flex-wrap items-center justify-between gap-3 border-sky-200 bg-sky/30 p-4">
          <div className="text-sm">
            <div className="font-semibold">Fill from your connected systems</div>
            <div className="text-stone-600">Pull your figures from {p.vendorSystems.join(", ")}. Values you typed yourself are kept.</div>
            {syncMsg && <div className={`mt-1 text-xs ${syncMsg.ok ? "text-emerald-700" : "text-red-700"}`}>{syncMsg.text}{syncMsg.problems?.map((x, i) => <div key={i} className="text-stone-500">{x}</div>)}</div>}
          </div>
          <button type="button" className="btn-primary" disabled={syncing} onClick={fillFromSystems}>{syncing ? "Fetching…" : "⇄ Fill from my connected systems"}</button>
        </section>
      )}

      {(() => {
        const visibleSections = def.sections.filter((sec) => sec.questions.some((q) => isVisible(q, answers)));
        const paged = !!settings.paged && visibleSections.length > 1;
        const current = Math.min(page, Math.max(0, visibleSections.length - 1));
        const shown = paged ? [visibleSections[current]] : visibleSections;
        const vendorQs = visibleSections.flatMap((sec) => sec.questions).filter((q) => isVisible(q, answers) && q.answeredBy !== "org" && q.type !== "computed");
        const done = vendorQs.filter((q) => q.type === "file" ? attsFor(q.key).length > 0 : !isEmptyAnswer(answers[q.key])).length;
        return (
          <>
            {settings.showProgress && vendorQs.length > 0 && (
              <div className="card p-3">
                <div className="mb-1 flex justify-between text-xs text-stone-500"><span>{paged ? `Page ${current + 1} of ${visibleSections.length}` : "Progress"}</span><span>{done} of {vendorQs.length} answered</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.round((done / vendorQs.length) * 100)}%` }} /></div>
              </div>
            )}
            {shown.map((s) => {
              const qs = s.questions.filter((q) => isVisible(q, answers));
              return (
                <section key={s.id} className="card p-4 md:p-6">
                  <h2 className="text-3xl">{s.title}</h2>
                  {s.description && <p className="mt-1 text-sm text-stone-500">{pipe(s.description, def, answers)}</p>}
                  <div className="mt-4 space-y-5">
                    {qs.map((q) => (
                      <div key={q.key} id={`q-${q.key}`}>
                        <label className="mb-1 block text-sm font-semibold">{pipe(q.label, def, answers)}{q.required && q.answeredBy !== "org" && <span className="text-red-600"> *</span>}{q.unit && <span className="font-normal text-stone-500"> ({q.unit})</span>}</label>
                        {q.help && <p className="mb-1.5 text-xs text-stone-500">{pipe(q.help, def, answers)}</p>}
                        {q.answeredBy === "org" ? (
                          <div className="rounded-xl border border-dashed border-line bg-sky/40 px-3 py-2 text-sm">
                            {isEmptyAnswer(answers[q.key]) ? <span className="text-stone-500">Provided by {p.orgName ?? "the requesting company"}&apos;s systems</span> : <><span className="font-semibold">{displayValue(q, answers[q.key])}</span> <span className="text-xs text-stone-500">· from {p.orgName ?? "the requesting company"}&apos;s systems</span></>}
                          </div>
                        ) : q.type === "file" ? (
                          <div className="space-y-2">
                            {!ro && <input type="file" multiple={q.multiple} accept={q.accept?.map((a) => `.${a}`).join(",")} onChange={(e) => { upload(q, e.target.files); e.target.value = ""; }} className="block text-sm" />}
                            {attsFor(q.key).map((a) => <AttachmentCard key={a.id} a={a} token={p.token} onRemove={ro ? undefined : () => removeAtt(a.id)} />)}
                          </div>
                        ) : (
                          <Field q={q} value={answers[q.key]} other={answers[`${q.key}__other`]} onOther={(v) => setAnswer(`${q.key}__other`, v)} onChange={(v) => setAnswer(q.key, v)} readOnly={ro} answers={answers} seed={p.seed ?? p.token ?? "preview"} />
                        )}
                        {meta[q.key]?.source === "ai" && (
                          <p className="mt-1 text-xs text-brand-700">✦ Pre-filled from {meta[q.key].filename ?? "your document"}{meta[q.key].confidence !== undefined && ` · ${Math.round((meta[q.key].confidence ?? 0) * 100)}% confidence`}{meta[q.key].evidence && <span className="text-stone-500"> · “{meta[q.key].evidence}”</span>}</p>
                        )}
                        {meta[q.key]?.source === "connector" && q.answeredBy !== "org" && !isEmptyAnswer(answers[q.key]) && (
                          <p className="mt-1 text-xs text-sky-800">⇄ Filled from {meta[q.key].owner === "vendor" ? (meta[q.key].connectorName ?? meta[q.key].connector?.split(" · ")[0] ?? "your connected systems") : `${p.orgName ?? "the requesting company"}'s systems`}{!ro && " · you can edit this"}{meta[q.key].owner === "vendor" && meta[q.key].evidence && <span className="text-stone-500"> · {meta[q.key].evidence}</span>}</p>
                        )}
                        {errors[q.key] && <p className="mt-1 text-xs text-red-700">{errors[q.key]}</p>}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
            {paged && (
              <div className="flex justify-between">
                <button className="btn-secondary" disabled={current === 0} onClick={() => { setPage(current - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>← Back</button>
                {current < visibleSections.length - 1 && <button className="btn-primary" onClick={() => { setPage(current + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Next →</button>}
              </div>
            )}
          </>
        );
      })()}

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

function isEmptyAnswer(v: unknown) {
  return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0);
}

function displayValue(q: Question, v: unknown): string {
  if (isEmptyAnswer(v)) return "—";
  const label = (x: unknown) => q.options?.find((o) => o.value === x)?.label ?? String(x);
  if (q.type === "boolean") return v ? "Yes" : "No";
  if (q.type === "checkbox" || q.type === "ranking") return (v as unknown[]).map(label).join(", ");
  if (q.type === "radio" || q.type === "select") return label(v);
  if (q.type === "matrix") return Object.entries(v as Record<string, string>).map(([r, c]) => `${q.rows?.find((x) => x.value === r)?.label ?? r}: ${label(c)}`).join("; ");
  if (q.type === "daterange") { const r = v as { start?: string; end?: string }; return `${r.start ?? "?"} → ${r.end ?? "?"}`; }
  return String(v) + (q.unit ? ` ${q.unit}` : "");
}

/** Piping: {{question_key}} in labels/help is replaced by that answer. */
function pipe(text: string, def: TemplateDefinition, answers: Record<string, unknown>) {
  if (!text.includes("{{")) return text;
  return text.replace(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g, (_, k: string) => {
    const q = allQuestions(def).find((x) => x.key === k);
    const v = answers[k];
    return q && !isEmptyAnswer(v) ? displayValue(q, v) : "…";
  });
}

/** Stable per-respondent shuffle so options don't jump around between renders. */
function shuffled(opts: Option[], seed: string): Option[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const a = [...opts];
  for (let i = a.length - 1; i > 0; i--) { h = Math.imul(h ^ i, 16777619); const j = Math.abs(h) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function Field({ q, value, onChange, readOnly, answers, other, onOther, seed }: { q: Question; value: unknown; onChange: (v: unknown) => void; readOnly: boolean; answers: Record<string, unknown>; other?: unknown; onOther?: (v: string) => void; seed: string }) {
  const str = value === undefined || value === null ? "" : String(value);
  const opts = q.options ? (q.randomize ? shuffled(q.options, seed + q.key) : q.options) : [];
  const otherBox = (on: boolean) => q.allowOther && on && (
    <input className="input mt-2 max-w-sm" placeholder="Please specify" value={String(other ?? "")} onChange={(e) => onOther?.(e.target.value)} disabled={readOnly} />
  );
  switch (q.type) {
    case "textarea": return <textarea className="input" rows={4} placeholder={q.placeholder} value={str} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />;
    case "number": return <input className="input max-w-xs" type="number" step="any" min={q.min} max={q.max} placeholder={q.placeholder} value={str} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} disabled={readOnly} />;
    case "email": case "url": case "date": case "time": return <input className="input max-w-sm" type={q.type} placeholder={q.placeholder} value={str} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />;
    case "daterange": {
      const r = (value as { start?: string; end?: string }) ?? {};
      return <div className="flex flex-wrap items-center gap-2"><input type="date" className="input max-w-[11rem]" value={r.start ?? ""} onChange={(e) => onChange({ ...r, start: e.target.value })} disabled={readOnly} /><span className="text-stone-400">to</span><input type="date" className="input max-w-[11rem]" value={r.end ?? ""} onChange={(e) => onChange({ ...r, end: e.target.value })} disabled={readOnly} /></div>;
    }
    case "select": return <div><select className="input max-w-sm" value={str} onChange={(e) => onChange(e.target.value || null)} disabled={readOnly}><option value="">Select…</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}{q.allowOther && <option value={OTHER}>Other…</option>}</select>{otherBox(value === OTHER)}</div>;
    case "radio": return <div><div className="flex flex-wrap gap-x-5 gap-y-2">{opts.map((o) => <label key={o.value} className="flex items-center gap-1.5 text-sm"><input type="radio" name={q.key} checked={value === o.value} onChange={() => onChange(o.value)} disabled={readOnly} />{o.label}</label>)}{q.allowOther && <label className="flex items-center gap-1.5 text-sm"><input type="radio" name={q.key} checked={value === OTHER} onChange={() => onChange(OTHER)} disabled={readOnly} />Other</label>}</div>{otherBox(value === OTHER)}</div>;
    case "checkbox": {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      const toggle = (v: string, on: boolean) => onChange(on ? [...arr, v] : arr.filter((x) => x !== v));
      return <div><div className="flex flex-wrap gap-x-5 gap-y-2">{opts.map((o) => <label key={o.value} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={arr.includes(o.value)} onChange={(e) => toggle(o.value, e.target.checked)} disabled={readOnly} />{o.label}</label>)}{q.allowOther && <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={arr.includes(OTHER)} onChange={(e) => toggle(OTHER, e.target.checked)} disabled={readOnly} />Other</label>}</div>{otherBox(arr.includes(OTHER))}</div>;
    }
    case "boolean": return <div className="flex gap-4">{[["Yes", true], ["No", false]].map(([l, v]) => <label key={String(l)} className="flex items-center gap-1.5 text-sm"><input type="radio" name={q.key} checked={value === v} onChange={() => onChange(v)} disabled={readOnly} />{String(l)}</label>)}</div>;
    case "rating": {
      const max = q.max ?? 5;
      return <div className="flex flex-wrap gap-1">{Array.from({ length: max }, (_, i) => i + 1).map((n) => <button type="button" key={n} disabled={readOnly} onClick={() => onChange(n)} aria-label={`${n} of ${max}`} className={`h-9 w-9 rounded-full border text-lg ${Number(value) >= n ? "border-amber-300 bg-butter text-amber-700" : "border-line bg-white text-stone-300"}`}>★</button>)}</div>;
    }
    case "nps": return (
      <div>
        <div className="flex flex-wrap gap-1">{Array.from({ length: 11 }, (_, n) => n).map((n) => <button type="button" key={n} disabled={readOnly} onClick={() => onChange(n)} className={`h-9 w-9 rounded-xl border text-sm font-semibold ${Number(value) === n && str !== "" ? (n >= 9 ? "border-emerald-500 bg-mint text-emerald-800" : n >= 7 ? "border-amber-400 bg-butter text-amber-800" : "border-rose-300 bg-rose-100 text-rose-800") : "border-line bg-white"}`}>{n}</button>)}</div>
        <div className="mt-1 flex max-w-[30rem] justify-between text-xs text-stone-500"><span>Not at all likely</span><span>Extremely likely</span></div>
      </div>
    );
    case "slider": {
      const min = q.min ?? 0, max = q.max ?? 100;
      return <div className="flex max-w-md items-center gap-3"><input type="range" min={min} max={max} step={q.step ?? 1} value={str === "" ? min : Number(value)} onChange={(e) => onChange(Number(e.target.value))} disabled={readOnly} className="flex-1 accent-[#4f7a64]" /><span className="w-16 text-right text-sm font-semibold tabular-nums">{str === "" ? "—" : `${value}${q.unit ? ` ${q.unit}` : ""}`}</span></div>;
    }
    case "matrix": {
      const m = (value && typeof value === "object" ? value : {}) as Record<string, string>;
      return (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr><th /> {opts.map((o) => <th key={o.value} className="px-2 pb-1 text-center text-xs font-semibold text-stone-500">{o.label}</th>)}</tr></thead>
          <tbody>{(q.rows ?? []).map((r) => (
            <tr key={r.value} className="border-t border-line/60"><td className="py-2 pr-3">{r.label}</td>
              {opts.map((o) => <td key={o.value} className="text-center"><input type="radio" aria-label={`${r.label}: ${o.label}`} name={`${q.key}-${r.value}`} checked={m[r.value] === o.value} onChange={() => onChange({ ...m, [r.value]: o.value })} disabled={readOnly} /></td>)}</tr>
          ))}</tbody>
        </table></div>
      );
    }
    case "ranking": {
      const order = Array.isArray(value) && (value as string[]).length === opts.length ? (value as string[]) : opts.map((o) => o.value);
      const move = (i: number, d: number) => { const a = [...order]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
      return (
        <ol className="max-w-md space-y-1.5">{order.map((v, i) => (
          <li key={v} className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm">
            <span className="font-hand w-6 text-xl text-brand-600">{i + 1}</span><span className="flex-1">{q.options?.find((o) => o.value === v)?.label ?? v}</span>
            {!readOnly && <><button type="button" className="btn-secondary btn-sm" onClick={() => move(i, -1)} aria-label="Move up">↑</button><button type="button" className="btn-secondary btn-sm" onClick={() => move(i, 1)} aria-label="Move down">↓</button></>}
          </li>))}
          {!Array.isArray(value) && !readOnly && <li className="text-xs text-stone-500">Reorder with the arrows, then <button type="button" className="underline" onClick={() => onChange(order)}>confirm this order</button>.</li>}
        </ol>
      );
    }
    case "computed": return <ComputedValue q={q} answers={answers} />;
    default: return <input className="input" placeholder={q.placeholder} value={str} onChange={(e) => onChange(e.target.value)} disabled={readOnly} />;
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
