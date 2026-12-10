"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useGuide } from "@/components/guide";
import type { Preferences } from "@/lib/preferences";

/** The signed-in user's own settings: hints / tutorial mode and how surveys are shown. */
export function PreferencesForm({ initial }: { initial: Preferences }) {
  const [prefs, setPrefs] = useState(initial);
  const [msg, setMsg] = useState("");
  const guide = useGuide();
  const router = useRouter();
  const save = async (patch: Record<string, unknown>, note: string) => {
    const before = prefs;
    setPrefs((cur) => ({ ...cur, ...(typeof patch.hints === "boolean" ? { hints: patch.hints } : {}), ...(patch.surveyView === "cards" || patch.surveyView === "form" ? { surveyView: patch.surveyView } : {}) }));
    const r = await fetch("/api/me/preferences", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
    if (!r.ok) { setPrefs(before); setMsg("Couldn't save — try again."); return; }
    setPrefs(await r.json());
    setMsg(note);
    router.refresh();
  };
  return (
    <div className="space-y-4">
      <section className="card p-5" data-tour="account-hints">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-hand text-3xl">Hints &amp; tutorial mode</h2>
            <p className="mt-1 text-sm text-stone-600">Short walk-throughs the first time you open a screen, arrows pointing at the right button, and a &ldquo;Need a hand?&rdquo; note if you seem stuck. The <b>?</b> button in the corner always works, even with hints off.</p>
          </div>
          <label className="flex cursor-pointer items-center gap-3">
            <span className="text-sm font-semibold">{prefs.hints ? "On" : "Off"}</span>
            <input type="checkbox" role="switch" data-testid="pref-hints" className="peer sr-only" checked={prefs.hints}
              onChange={(e) => { guide.setEnabled(e.target.checked); save({ hints: e.target.checked }, e.target.checked ? "Hints are on." : "Hints are off."); }} />
            <span className="relative h-7 w-12 rounded-full bg-stone-300 transition peer-checked:bg-brand-500 after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
          </label>
        </div>
        <button className="btn-secondary btn-sm mt-3" onClick={() => save({ resetTours: true, hints: true }, "Walk-throughs will play again on each screen.")}>Replay all walk-throughs</button>
      </section>
      <section className="card p-5">
        <h2 className="font-hand text-3xl">How surveys look</h2>
        <p className="mt-1 text-sm text-stone-600">You can also switch inside any survey.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([["cards", "One question at a time", "A card per question with Next and Back. Easiest to follow."], ["form", "The whole form", "Every section on one long page."]] as const).map(([v, t, d]) => (
            <label key={v} className="cursor-pointer rounded-2xl border border-line bg-white p-3 has-[:checked]:border-brand-500 has-[:checked]:bg-mint/40">
              <input type="radio" name="surveyView" className="mr-2" checked={prefs.surveyView === v} onChange={() => save({ surveyView: v }, "Saved.")} data-testid={`pref-view-${v}`} />
              <b>{t}</b><div className="mt-0.5 text-xs text-stone-500">{d}</div>
            </label>
          ))}
        </div>
      </section>
      {msg && <p className="text-sm text-emerald-700" role="status">{msg}</p>}
    </div>
  );
}
