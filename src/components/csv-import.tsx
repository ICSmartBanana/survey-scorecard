"use client";
import { useActionState } from "react";

export function CsvImport({ action, title, columns, extra }: { action: (s: { message: string }, f: FormData) => Promise<{ message: string }>; title: string; columns: string; extra?: React.ReactNode }) {
  const [state, formAction, pending] = useActionState(action, { message: "" });
  return (
    <form action={formAction} className="card space-y-3 p-4">
      <div className="font-hand text-2xl">{title}</div>
      <p className="text-xs text-stone-500">CSV with a header row: <code className="rounded bg-stone-100 px-1">{columns}</code></p>
      <input type="file" name="file" accept=".csv,text/csv" className="block w-full text-sm" />
      <textarea name="csv" rows={3} className="input font-mono text-xs" placeholder="…or paste CSV here" />
      {extra}
      <button className="btn-secondary" disabled={pending}>{pending ? "Importing…" : "Import"}</button>
      {state.message && <p className="text-sm text-stone-700">{state.message}</p>}
    </form>
  );
}
