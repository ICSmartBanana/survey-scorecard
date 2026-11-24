"use client";
import { useActionState } from "react";
import { createScimToken } from "./actions";
export function ScimTokenForm() {
  const [state, action, pending] = useActionState(createScimToken, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input name="name" className="input w-48" placeholder="e.g. Okta" />
      <button className="btn-secondary" disabled={pending}>Generate token</button>
      {state.token && <div className="w-full rounded-xl bg-amber-50 p-2 text-xs">Copy this now — it won&apos;t be shown again: <code className="break-all font-mono">{state.token}</code></div>}
    </form>
  );
}
