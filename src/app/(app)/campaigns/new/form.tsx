"use client";
import { useActionState, useState } from "react";
import { createCampaign } from "../actions";

export function CampaignForm({ templates, vendors, categories, today }: { templates: { id: string; name: string }[]; vendors: { id: string; name: string; category: string | null }[]; categories: string[]; today: string }) {
  const [state, action, pending] = useActionState(createCampaign, {});
  const [q, setQ] = useState("");
  const [freq, setFreq] = useState("QUARTERLY");
  const [collector, setCollector] = useState("VENDORS");
  return (
    <form action={action} className="card max-w-3xl space-y-4 p-5">
      <div><label className="label">Name</label><input name="name" className="input" placeholder="Quarterly supplier ESG data" required /></div>
      <div>
        <label className="label">Who responds?</label>
        <div className="grid gap-2 sm:grid-cols-2">
          {[["VENDORS", "Selected vendors", "Recurring requests with invites, reminders, review and scoring."], ["PUBLIC", "Anyone with a link", "Anonymous or named web link + QR code — like a classic survey."]].map(([v, t, d]) => (
            <label key={v} className={`cursor-pointer rounded-xl border p-3 text-sm ${collector === v ? "border-brand-500 bg-mint/40" : "border-line bg-white"}`}>
              <input type="radio" name="collector" value={v} checked={collector === v} onChange={() => setCollector(v)} className="mr-2" /><b>{t}</b><div className="mt-1 text-xs text-stone-500">{d}</div>
            </label>
          ))}
        </div>
      </div>
      <div><label className="label">Template (latest published version)</label>
        <select name="templateId" className="input" required>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        {!templates.length && <p className="mt-1 text-xs text-red-700">No published templates yet.</p>}</div>
      {collector === "PUBLIC" ? (
        <div className="grid gap-4 md:grid-cols-3">
          <div><label className="label">Opens</label><input name="startDate" type="date" defaultValue={today} className="input" required /></div>
          <div><label className="label">Closes (optional)</label><input name="endDate" type="date" className="input" /></div>
          <div><label className="label">Response limit (optional)</label><input name="responseLimit" type="number" min={1} className="input" /></div>
        </div>
      ) : <>
      <div className="grid gap-4 md:grid-cols-4">
        <div><label className="label">Frequency</label><select name="frequency" value={freq} onChange={(e) => setFreq(e.target.value)} className="input">
          <option value="ONCE">One-time</option><option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option><option value="YEARLY">Yearly</option></select></div>
        <div><label className="label">Start</label><input name="startDate" type="date" defaultValue={today} className="input" required /></div>
        <div><label className="label">End (optional)</label><input name="endDate" type="date" className="input" /></div>
        <div><label className="label">Days to respond</label><input name="dueDays" type="number" min={1} defaultValue={14} className="input" /></div>
      </div>
      <p className="text-xs text-stone-500">{freq === "ONCE" ? "One request is sent on the start date." : `Each request asks for the ${freq.toLowerCase().replace("ly", "")} that just ended. The first request (on the start date) covers the last completed period.`}</p>
      <div><label className="label">Reminders (days before due)</label><input name="reminderDays" defaultValue="7,3,1" className="input max-w-xs" /></div>
      {categories.length > 0 && (
        <div><label className="label">Include every vendor in these categories</label>
          <div className="flex flex-wrap gap-3">{categories.map((c) => <label key={c} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="categories" value={c} />{c}</label>)}</div></div>
      )}
      <div>
        <label className="label">…and/or pick vendors</label>
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input mb-2" placeholder="Filter vendors" />
        <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-line p-2">
          {vendors.map((v) => (
            <label key={v.id} className={`flex items-center gap-2 text-sm ${v.name.toLowerCase().includes(q.toLowerCase()) ? "" : "hidden"}`}>
              <input type="checkbox" name="vendorIds" value={v.id} />{v.name}{v.category && <span className="text-xs text-stone-400">{v.category}</span>}
            </label>
          ))}
          {!vendors.length && <p className="text-sm text-stone-500">No active vendors.</p>}
        </div>
      </div>
      </>}
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Scheduling…" : "Schedule survey"}</button>
    </form>
  );
}
