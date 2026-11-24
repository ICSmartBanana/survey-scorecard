"use client";
import { useActionState } from "react";
import { importTemplate } from "./actions";
export function ImportForm() {
  const [state, action, pending] = useActionState(importTemplate, {});
  return (
    <form action={action} className="card space-y-3 p-4">
      <div className="text-sm font-semibold">Import an existing questionnaire</div>
      <p className="text-xs text-zinc-500">Upload your current form (Word, PDF, Excel or a photo). The import agent rebuilds it as an editable template with the right input types.</p>
      <input type="file" name="file" accept=".docx,.pdf,.xlsx,.csv,.txt,.png,.jpg,.jpeg" className="block w-full text-sm" required />
      <button className="btn-secondary" disabled={pending}>{pending ? "Reading document…" : "Import"}</button>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
    </form>
  );
}
