"use client";
import { useActionState, useState } from "react";
import { saveBranding } from "./actions";
import type { Branding } from "@/lib/brand";
import { LANGUAGE_NAMES } from "@/lib/i18n";

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function ColorField({ name, label, initial, fallback }: { name: string; label: string; initial?: string; fallback: string }) {
  const [v, setV] = useState(initial ?? "");
  const valid = !v || HEX.test(v);
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${label} picker`} value={HEX.test(v) && v.length === 7 ? v : fallback} onChange={(e) => setV(e.target.value)} className="h-9 w-11 cursor-pointer rounded-lg border border-line bg-white" />
        <input id={name} name={name} value={v} onChange={(e) => setV(e.target.value)} placeholder={`default (${fallback})`} className={`input font-mono ${valid ? "" : "border-red-400"}`} />
        {v && <button type="button" className="btn-secondary btn-sm" onClick={() => setV("")}>Reset</button>}
      </div>
    </div>
  );
}

export function BrandingForm({ branding, defaultLanguage, productName }: { branding: Branding; defaultLanguage?: string; productName: string }) {
  const [state, action, pending] = useActionState(saveBranding, {});
  return (
    <form action={action} className="grid gap-3 md:grid-cols-2">
      <div className="md:col-span-2"><label className="label" htmlFor="logoUrl">Logo URL</label><input id="logoUrl" name="logoUrl" defaultValue={branding.logoUrl} className="input" placeholder="https://cdn.example.com/logo.svg" /></div>
      <ColorField name="primaryColor" label="Primary color (buttons, links)" initial={branding.primaryColor} fallback="#4f7a64" />
      <ColorField name="accentColor" label="Accent color (highlights, progress)" initial={branding.accentColor} fallback="#7fa98f" />
      <div><label className="label" htmlFor="appName">Brand / app display name</label><input id="appName" name="appName" defaultValue={branding.appName} className="input" placeholder={productName} maxLength={60} /></div>
      <div><label className="label" htmlFor="emailFromName">Email from-name</label><input id="emailFromName" name="emailFromName" defaultValue={branding.emailFromName} className="input" placeholder={branding.appName || productName} maxLength={60} /></div>
      <div>
        <label className="label" htmlFor="defaultLanguage">Default survey language</label>
        <select id="defaultLanguage" name="defaultLanguage" defaultValue={defaultLanguage ?? ""} className="input">
          <option value="">Respondent&apos;s browser language</option>
          {Object.entries(LANGUAGE_NAMES).map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}
        </select>
        <p className="mt-1 text-xs text-stone-500">Used when a survey offers this language; otherwise the browser language, then the survey&apos;s base text.</p>
      </div>
      <div className="flex items-end gap-3 md:col-span-2">
        <button className="btn-primary" disabled={pending}>Save branding</button>
        {state.ok && <span className="text-sm text-emerald-700">Saved.</span>}
        {state.errors && <ul className="text-sm text-red-700">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      </div>
    </form>
  );
}
