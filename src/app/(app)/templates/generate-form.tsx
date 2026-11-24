"use client";
import { useActionState } from "react";
import { generateFromDescription } from "./actions";

export function GenerateForm() {
  const [state, action, pending] = useActionState(generateFromDescription, {});
  return (
    <form action={action} className="card space-y-3 p-4 lg:col-span-2">
      <div className="font-hand text-2xl">Describe the survey you need</div>
      <p className="text-xs text-stone-500">Who it&apos;s for and what you want to learn. The survey generator drafts sections, question types and answer options you can then edit.</p>
      <textarea name="brief" rows={3} className="input" placeholder="e.g. Quarterly feedback from our logistics suppliers on delivery performance, communication and sustainability practices, with a follow-up when they report a missed delivery." required minLength={8} maxLength={4000} />
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>{pending ? "Drafting survey…" : "Generate survey"}</button>
        {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      </div>
    </form>
  );
}
