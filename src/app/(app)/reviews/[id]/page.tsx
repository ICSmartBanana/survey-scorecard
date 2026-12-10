import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { isVisible } from "@/lib/validate-template";
import { respondentLabel, type Question, type TemplateDefinition } from "@/lib/types";
import { PageHeader, StatusBadge, GradeBadge, fmtDate } from "@/components/ui";
import { AttachmentCard } from "@/components/survey-form";
import { Hint } from "@/components/guide";
import { reviewerAttachmentView } from "@/lib/survey-access";
import { mapDiscovered, addDiscoveredAsField } from "../../fields/actions";
import type { Discovered } from "@/lib/agents/extractor";
import { crossChecks, crossCheckTolerance, describeCrossCheck } from "@/lib/crosscheck";
import { approve, requestChanges, editAnswer, reviewAttachment, reprocessAttachment, rescore, syncFromSystems } from "../actions";

type Meta = Record<string, { source: string; filename?: string; confidence?: number; connector?: string; connectorName?: string; owner?: string; evidence?: string }>;
const SRC: Record<string, string> = { ai: "bg-brand-100 text-brand-700", vendor: "bg-stone-100 text-stone-600", reviewer: "bg-violet-100 text-violet-800", connector: "bg-sky text-sky-800" };

function show(q: Question, v: unknown) {
  if (v === undefined || v === null || v === "") return <span className="text-stone-400">—</span>;
  if (q.type === "boolean") return v ? "Yes" : "No";
  if (q.type === "radio" || q.type === "select") return q.options?.find((o) => o.value === v)?.label ?? String(v);
  if (q.type === "checkbox" && Array.isArray(v)) return v.map((x) => q.options?.find((o) => o.value === x)?.label ?? x).join(", ") || "—";
  if (q.type === "daterange") { const r = v as { start?: string; end?: string }; return `${r.start ?? "?"} → ${r.end ?? "?"}`; }
  return String(v);
}

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const s = await db.submission.findFirst({
    where: { id: (await params).id, orgId: user.orgId },
    include: { vendor: true, campaign: { include: { templateVersion: true } }, attachments: { orderBy: { createdAt: "asc" } }, score: true, history: { orderBy: { createdAt: "desc" }, take: 100 } },
  });
  if (!s) notFound();
  const review = can(user.role, "submissions.review");
  const def = s.campaign.templateVersion.definition as unknown as TemplateDefinition;
  const answers = s.answers as Record<string, unknown>;
  const meta = s.answerMeta as Meta;
  const actors = await db.user.findMany({ where: { id: { in: s.history.map((h) => h.actorId).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const actorName = (id: string | null) => actors.find((a) => a.id === id)?.name;
  const syncRuns = await db.syncRun.findMany({ where: { submissionId: s.id }, orderBy: { startedAt: "desc" }, take: 5 });
  const dictionary = await db.fieldDefinition.findMany({ where: { orgId: user.orgId }, orderBy: { label: "asc" }, select: { key: true, label: true } });
  const params2 = s.score?.parameters as Record<string, { name: string; raw: number | null; score: number | null }> | undefined;
  const metrics = s.score?.metrics as Record<string, number | null> | undefined;
  const checks = crossChecks(def, answers, meta, crossCheckTolerance(user.org.settings));
  const failedChecks = checks.filter((c) => !c.ok);
  const firstAtt = s.attachments[0]?.id;

  return (
    <>
      <PageHeader title={`${respondentLabel(s)} · ${s.vendor ? s.periodKey : "public response"}`}
        subtitle={<><Link href={`/campaigns/${s.campaignId}`} className="underline">{s.campaign.name}</Link> · due {fmtDate(s.dueDate)} · submitted {fmtDate(s.submittedAt)} · <a className="underline" href={`/s/${s.accessToken}`} target="_blank">vendor view</a></>}
        actions={<StatusBadge status={s.status} />} />

      {review && s.status === "SUBMITTED" && (
        <Hint id="review-howto" className="mb-4">Check the answers below — tags show where each came from (<b>AI</b> = read from a document; hover for the quote). Then press <b>Approve &amp; score</b>, or write a note and press <b>Request changes</b>.</Hint>
      )}
      {review && (
        <div data-tour="review-actions" className="card mb-6 flex flex-wrap items-end gap-3 p-4">
          <form action={approve} className="flex flex-1 flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={s.id} />
            <div className="min-w-64 flex-1"><label className="label">Note to vendor (optional for approval, required for changes)</label><input name="note" className="input" defaultValue={s.reviewNote ?? ""} /></div>
            <button className="btn-primary">{s.status === "APPROVED" ? "Re-approve" : "Approve & score"}</button>
            <button formAction={requestChanges} className="btn-secondary">Request changes</button>
          </form>
          {s.vendor && <form action={syncFromSystems} className="flex items-center gap-2"><input type="hidden" name="id" value={s.id} /><label className="flex items-center gap-1 text-xs"><input type="checkbox" name="includeVendor" /> also fill empty vendor answers</label><button className="btn-secondary">⇄ Fetch from connected systems</button></form>}
          {s.status === "APPROVED" && <form action={rescore}><input type="hidden" name="id" value={s.id} /><button className="btn-secondary">Re-score with current framework</button></form>}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div data-tour="review-answers" className="space-y-6 lg:col-span-2">
          {def.sections.map((sec) => {
            const qs = sec.questions.filter((q) => isVisible(q, answers));
            if (!qs.length) return null;
            return (
              <section key={sec.id} className="card">
                <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">{sec.title}</h2>
                <div className="divide-y divide-line/60">
                  {qs.map((q) => (
                    <div key={q.key} className="px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="text-sm text-stone-600">{q.label}{q.unit && ` (${q.unit})`}</div>
                        {meta[q.key] && <span title={meta[q.key].evidence ?? ""} className={`badge ${SRC[meta[q.key].source] ?? ""}`}>{meta[q.key].source === "ai" ? `AI · ${meta[q.key].filename ?? "document"}${meta[q.key].confidence !== undefined ? ` · ${Math.round((meta[q.key].confidence ?? 0) * 100)}%` : ""}` : meta[q.key].source === "connector" ? `⇄ ${meta[q.key].connector}${meta[q.key].owner === "vendor" ? " (supplier's system)" : ""}` : meta[q.key].source}</span>}
                        {!meta[q.key] && q.answeredBy === "org" && <span className="badge bg-sky/60 text-sky-800">from our systems</span>}
                      </div>
                      {q.type === "file" ? (
                        <div className="mt-2 space-y-2">
                          {s.attachments.filter((a) => a.questionKey === q.key).map((a) => (
                            <div key={a.id} data-tour={a.id === firstAtt ? "review-evidence" : undefined}>
                              <AttachmentCard a={reviewerAttachmentView(a)} href={`/api/files/${a.id}`} hideDiscovered labels={Object.fromEntries((q.extraction?.fields ?? []).map((f) => [f.key, f.label]))} />
                              {review && (
                                <div className="mt-1 flex items-center gap-2 text-xs">
                                  <span className="text-stone-500">Evidence review:</span><StatusBadge status={a.reviewStatus} />
                                  <form action={reviewAttachment}><input type="hidden" name="attachmentId" value={a.id} /><input type="hidden" name="status" value="ACCEPTED" /><button className="text-emerald-700 hover:underline">accept</button></form>
                                  <form action={reviewAttachment}><input type="hidden" name="attachmentId" value={a.id} /><input type="hidden" name="status" value="REJECTED" /><button className="text-red-700 hover:underline">reject</button></form>
                                  <form action={reprocessAttachment}><input type="hidden" name="attachmentId" value={a.id} /><button className="text-stone-600 hover:underline">re-run agents</button></form>
                                </div>
                              )}
                              {((a.extraction as { discovered?: Discovered[] } | null)?.discovered ?? []).length > 0 && (
                                <details open className="mt-2 rounded-xl bg-lavender/40 p-2 text-xs">
                                  <summary className="cursor-pointer font-semibold">Also found on this document ({(a.extraction as unknown as { discovered: Discovered[] }).discovered.length})</summary>
                                  <table className="mt-1 w-full">
                                    <tbody>{(a.extraction as unknown as { discovered: Discovered[] }).discovered.map((d, i) => (
                                      <tr key={i} className="border-t border-line/60">
                                        <td className="py-1 pr-2 text-stone-600">{d.label}</td><td className="py-1 pr-2 font-semibold">{d.value}{d.unit ? ` ${d.unit}` : ""}</td>
                                        <td className="py-1 text-right">
                                          {review && (
                                            <span className="inline-flex flex-wrap justify-end gap-1">
                                              <form action={mapDiscovered} className="inline-flex gap-1">
                                                <input type="hidden" name="label" value={d.label} /><input type="hidden" name="value" value={d.value} /><input type="hidden" name="unit" value={d.unit ?? ""} /><input type="hidden" name="attachmentId" value={a.id} />
                                                <select name="fieldKey" defaultValue={d.suggestedField ?? ""} className="input w-36 py-0.5 text-xs"><option value="" disabled>map to…</option>{dictionary.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
                                                <button className="btn-secondary btn-sm">{d.suggestedField ? "Confirm" : "Map"}</button>
                                              </form>
                                              {!d.suggestedField && <form action={addDiscoveredAsField}><input type="hidden" name="label" value={d.label} /><input type="hidden" name="unit" value={d.unit ?? ""} /><input type="hidden" name="dataType" value={d.unit ? "number" : "string"} /><input type="hidden" name="back" value={`/reviews/${s.id}`} /><button className="btn-secondary btn-sm">New field</button></form>}
                                            </span>
                                          )}
                                        </td>
                                      </tr>))}</tbody>
                                  </table>
                                </details>
                              )}
                            </div>
                          ))}
                          {!s.attachments.some((a) => a.questionKey === q.key) && <span className="text-sm text-stone-400">No file</span>}
                        </div>
                      ) : (
                        <div className="mt-1 flex flex-wrap items-center gap-3">
                          <div className="font-medium">{show(q, answers[q.key])}</div>
                          {review && q.type !== "computed" && (
                            <details className="text-xs"><summary className="cursor-pointer text-stone-500 hover:underline">correct</summary>
                              <form action={editAnswer} className="mt-1 flex gap-2">
                                <input type="hidden" name="id" value={s.id} /><input type="hidden" name="key" value={q.key} />
                                <input name="value" className="input py-1 text-xs" defaultValue={typeof answers[q.key] === "object" ? JSON.stringify(answers[q.key]) : String(answers[q.key] ?? "")} />
                                <button className="btn-secondary btn-sm">Save</button>
                              </form>
                            </details>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <aside className="space-y-6">
          {checks.length > 0 && (
            <section data-tour="review-crosschecks" className={`card p-4 ${failedChecks.length ? "border-red-200" : ""}`} id="cross-checks">
              <h2 className="font-hand text-2xl">Cross-checks</h2>
              <p className="mb-2 text-xs text-stone-500">Supplier-reported figures vs. our systems for the same data field · tolerance ±{checks[0].tolerancePct}%</p>
              <ul className="space-y-2 text-sm">{checks.map((c) => (
                <li key={c.vendorKey + c.orgKey} className={`rounded-xl border p-2 ${c.ok ? "border-line" : "border-red-200 bg-rose-50"}`}>
                  <div className="flex items-start justify-between gap-2"><b>{c.orgLabel}</b><span className={`badge ${c.ok ? "bg-mint text-emerald-800" : "bg-red-100 text-red-800"}`}>{c.ok ? "match" : "mismatch"}</span></div>
                  <div className={c.ok ? "text-stone-600" : "text-red-800"}>{describeCrossCheck(c, `${user.org.name}'s systems`)}</div>
                </li>))}
              </ul>
            </section>
          )}
          <section data-tour="review-score" className="card p-4">
            <h2 className="font-hand text-2xl">Score</h2>
            {s.score ? (
              <>
                <div className="mt-2"><GradeBadge grade={s.score.grade} score={s.score.total} /></div>
                <div className="mt-3 space-y-1 text-sm">{params2 && Object.entries(params2).map(([k, p]) => (
                  <div key={k} className="flex justify-between gap-2"><span className="text-stone-600">{p.name}</span><span className="tabular-nums">{p.score === null ? "—" : p.score.toFixed(0)}</span></div>))}</div>
                {metrics && <div className="mt-3 border-t border-line/60 pt-3 text-xs text-stone-500">{Object.entries(metrics).map(([k, v]) => <div key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{v === null ? "—" : +v.toFixed(3)}</span></div>)}</div>}
              </>
            ) : <p className="mt-1 text-sm text-stone-500">Scored on approval.</p>}
          </section>
          {syncRuns.length > 0 && (
            <section className="card p-4">
              <h2 className="mb-2 font-hand text-2xl">System data syncs</h2>
              {syncRuns.map((r) => (
                <details key={r.id} className="mb-2 text-xs">
                  <summary className="cursor-pointer"><b>{r.status === "DONE" ? "✓" : "✕"}</b> {r.startedAt.toISOString().slice(0, 16).replace("T", " ")} · {(r.values as unknown[]).length} values · {r.mode}</summary>
                  <ul className="mt-1 space-y-1 border-l-2 border-line pl-2">{(r.log as { connector?: string; action: string; detail?: string; ok: boolean }[]).map((l, i) => <li key={i} className={l.ok ? "" : "text-red-700"}>{l.connector && <b>{l.connector}: </b>}{l.action}{l.detail && <span className="text-stone-500"> — {l.detail}</span>}</li>)}</ul>
                </details>
              ))}
            </section>
          )}
          <section data-tour="review-history" className="card p-4">
            <h2 className="mb-2 font-hand text-2xl">Answer history</h2>
            <ol className="space-y-2 text-xs">{s.history.map((h) => (
              <li key={h.id} className="border-l-2 border-line pl-2">
                <div><code>{h.questionKey}</code>: <span className="text-stone-400 line-through">{JSON.stringify(h.oldValue)}</span> → <b>{JSON.stringify(h.newValue)}</b></div>
                <div className="text-stone-500">{h.source}{actorName(h.actorId) ? ` · ${actorName(h.actorId)}` : ""} · {h.createdAt.toISOString().slice(0, 16).replace("T", " ")}</div>
              </li>))}
              {!s.history.length && <li className="text-stone-400">No changes yet.</li>}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}
