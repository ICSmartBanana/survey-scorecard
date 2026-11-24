import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { isVisible } from "@/lib/validate-template";
import type { Question, TemplateDefinition } from "@/lib/types";
import { PageHeader, StatusBadge, GradeBadge, fmtDate } from "@/components/ui";
import { AttachmentCard } from "@/components/survey-form";
import { attachmentView } from "@/lib/survey-access";
import { approve, requestChanges, editAnswer, reviewAttachment, reprocessAttachment, rescore } from "../actions";

type Meta = Record<string, { source: string; filename?: string; confidence?: number }>;
const SRC: Record<string, string> = { ai: "bg-brand-100 text-brand-700", vendor: "bg-stone-100 text-stone-600", reviewer: "bg-violet-100 text-violet-800" };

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
  const params2 = s.score?.parameters as Record<string, { name: string; raw: number | null; score: number | null }> | undefined;
  const metrics = s.score?.metrics as Record<string, number | null> | undefined;

  return (
    <>
      <PageHeader title={`${s.vendor.name} · ${s.periodKey}`}
        subtitle={<><Link href={`/campaigns/${s.campaignId}`} className="underline">{s.campaign.name}</Link> · due {fmtDate(s.dueDate)} · submitted {fmtDate(s.submittedAt)} · <a className="underline" href={`/s/${s.accessToken}`} target="_blank">vendor view</a></>}
        actions={<StatusBadge status={s.status} />} />

      {review && (
        <div className="card mb-6 flex flex-wrap items-end gap-3 p-4">
          <form action={approve} className="flex flex-1 flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={s.id} />
            <div className="min-w-64 flex-1"><label className="label">Note to vendor (optional for approval, required for changes)</label><input name="note" className="input" defaultValue={s.reviewNote ?? ""} /></div>
            <button className="btn-primary">{s.status === "APPROVED" ? "Re-approve" : "Approve & score"}</button>
            <button formAction={requestChanges} className="btn-secondary">Request changes</button>
          </form>
          {s.status === "APPROVED" && <form action={rescore}><input type="hidden" name="id" value={s.id} /><button className="btn-secondary">Re-score with current framework</button></form>}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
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
                        {meta[q.key] && <span className={`badge ${SRC[meta[q.key].source] ?? ""}`}>{meta[q.key].source === "ai" ? `AI · ${meta[q.key].filename ?? "document"}${meta[q.key].confidence !== undefined ? ` · ${Math.round((meta[q.key].confidence ?? 0) * 100)}%` : ""}` : meta[q.key].source}</span>}
                      </div>
                      {q.type === "file" ? (
                        <div className="mt-2 space-y-2">
                          {s.attachments.filter((a) => a.questionKey === q.key).map((a) => (
                            <div key={a.id}>
                              <AttachmentCard a={attachmentView(a)} href={`/api/files/${a.id}`} />
                              {review && (
                                <div className="mt-1 flex items-center gap-2 text-xs">
                                  <span className="text-stone-500">Evidence review:</span><StatusBadge status={a.reviewStatus} />
                                  <form action={reviewAttachment}><input type="hidden" name="attachmentId" value={a.id} /><input type="hidden" name="status" value="ACCEPTED" /><button className="text-emerald-700 hover:underline">accept</button></form>
                                  <form action={reviewAttachment}><input type="hidden" name="attachmentId" value={a.id} /><input type="hidden" name="status" value="REJECTED" /><button className="text-red-700 hover:underline">reject</button></form>
                                  <form action={reprocessAttachment}><input type="hidden" name="attachmentId" value={a.id} /><button className="text-stone-600 hover:underline">re-run agents</button></form>
                                </div>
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
          <section className="card p-4">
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
          <section className="card p-4">
            <h2 className="mb-2 text-sm font-semibold">Answer history</h2>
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
