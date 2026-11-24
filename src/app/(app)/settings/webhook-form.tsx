"use client";
import { useActionState } from "react";
import { createWebhook } from "./actions";

export function WebhookForm({ events }: { events: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(createWebhook, {});
  return (
    <form action={action} className="space-y-3">
      <div><label className="label" htmlFor="wh-url">Endpoint URL</label><input id="wh-url" name="url" type="url" className="input" placeholder="https://hooks.example.com/assay" required /></div>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        <legend className="label">Events</legend>
        {events.map((e) => <label key={e.value} className="flex items-center gap-1.5"><input type="checkbox" name="events" value={e.value} defaultChecked={e.value === "submission.submitted"} /> {e.label} <code className="text-xs text-stone-400">{e.value}</code></label>)}
      </fieldset>
      <button className="btn-secondary" disabled={pending}>Add webhook</button>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.secret && <div className="rounded-xl bg-amber-50 p-2 text-xs">Signing secret — copy it now, it won&apos;t be shown again: <code className="break-all font-mono" data-testid="webhook-secret">{state.secret}</code></div>}
    </form>
  );
}
