import type { ReactNode } from "react";
import { decryptJson, mask } from "@/lib/connectors/crypto";
import type { ConnectorConfig, ConnectorSecrets } from "@/lib/connectors/auth";
import { PageHeader, StatusBadge } from "@/components/ui";

type Action = (f: FormData) => Promise<void>;
export interface ConnectorDetailProps {
  c: {
    id: string; name: string; kind: string; baseUrl: string; authType: string; status: string; config: unknown; secrets: string | null; lastTestResult: unknown;
    endpoints: { id: string; name: string; method: string; path: string; description: string | null; mappings: unknown }[];
    runs: { id: string; startedAt: Date; status: string; values: unknown; submission: { periodKey: string; vendor: { name: string } | null } | null }[];
  };
  actions: { test: Action; update: Action; remove: Action; addEndpoint: Action; deleteEndpoint: Action };
  flash: { connected?: string; error?: string };
  fieldHint: ReactNode;
  subtitleExtra?: ReactNode;
}

/** Connector settings, endpoints/mappings and recent syncs — shared by the admin pages and the supplier portal. */
export function ConnectorDetail({ c, actions, flash, fieldHint, subtitleExtra }: ConnectorDetailProps) {
  const cfg = (c.config ?? {}) as ConnectorConfig;
  const sec = decryptJson<ConnectorSecrets>(c.secrets);
  const test = c.lastTestResult as { ok?: boolean; summary?: string; sample?: string } | null;
  return (
    <>
      <PageHeader title={c.name} subtitle={<>{c.kind} · <span className="font-mono">{c.baseUrl}</span>{subtitleExtra}</>} actions={<>
        <form action={actions.test}><input type="hidden" name="id" value={c.id} /><button className="btn-primary">Test connection</button></form>
        {c.authType === "OAUTH2_AC" && <a className="btn-secondary" href={`/api/connectors/${c.id}/oauth/start`}>{sec.accessToken ? "Reconnect" : "Connect"}</a>}
      </>} />
      {flash.connected && <div className="card mb-4 border-emerald-200 bg-mint/50 p-3 text-sm">Connected — access granted and stored securely.</div>}
      {flash.error && <div className="card mb-4 border-red-200 bg-rose-50 p-3 text-sm text-red-800">{flash.error}</div>}
      {test && (
        <section className={`card mb-6 p-4 ${test.ok ? "" : "border-red-200"}`}>
          <div className="text-sm"><b>{test.ok ? "✓ Working" : "✕ Failed"}</b> — {test.summary}</div>
          {test.sample && <pre className="mt-2 max-h-56 overflow-auto rounded-xl bg-paper p-2 text-xs">{(() => { try { return JSON.stringify(JSON.parse(test.sample), null, 2); } catch { return test.sample; } })()}</pre>}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="text-2xl">Settings</h2>
          <form action={actions.update} className="mt-2 space-y-2 text-sm">
            <input type="hidden" name="id" value={c.id} />
            <div><label className="label">Name</label><input name="name" defaultValue={c.name} className="input" /></div>
            <div><label className="label">URL</label><input name="baseUrl" defaultValue={c.baseUrl} className="input font-mono text-xs" /></div>
            <div><label className="label">Description (for the AI agent)</label><input name="description" defaultValue={cfg.description ?? ""} className="input" /></div>
            <div className="text-xs text-stone-500">Auth: <b>{c.authType}</b>{sec.apiKey && ` · key ${mask(sec.apiKey)}`}{sec.token && ` · token ${mask(sec.token)}`}{sec.clientSecret && ` · client secret ${mask(sec.clientSecret)}`}{sec.accessToken && ` · access token held${sec.expiresAt ? ` (expires ${new Date(sec.expiresAt).toISOString().slice(0, 16).replace("T", " ")})` : ""}`}</div>
            {c.authType === "API_KEY" && <input name="apiKey" type="password" placeholder="New API key (blank = keep)" className="input" />}
            {c.authType === "BEARER" && <input name="token" type="password" placeholder="New token (blank = keep)" className="input" />}
            {c.authType.startsWith("OAUTH2") && <><input name="clientId" defaultValue={cfg.clientId} placeholder="Client ID" className="input" /><input name="clientSecret" type="password" placeholder="New client secret (blank = keep)" className="input" /><input name="tokenUrl" defaultValue={cfg.tokenUrl} placeholder="Token URL" className="input" />{c.authType === "OAUTH2_AC" && <input name="authorizeUrl" defaultValue={cfg.authorizeUrl} placeholder="Authorize URL" className="input" />}<input name="scopes" defaultValue={cfg.scopes} placeholder="Scopes" className="input" /></>}
            <div><label className="label">Status</label><select name="status" defaultValue={c.status} className="input"><option>ACTIVE</option><option>PAUSED</option></select></div>
            {c.kind !== "REST" && (
              <div><label className="label">Fixed mappings (JSON) — filled without AI</label>
                <textarea name="mappingsJson" rows={6} defaultValue={JSON.stringify(cfg.mappings ?? [], null, 2)} className="input font-mono text-xs" />
                <p className="mt-1 text-xs text-stone-500">{c.kind === "MCP" ? `[{ "tool": "get_x", "args": { "supplier_code": "{{vendor.code}}" }, "path": "score", "field": "audit_score" }]` : `[{ "question": "Rating for {{vendor.code}}?", "field": "responsiveness_rating" }]`} — anything unmapped is handled by the AI data agent.</p>
              </div>
            )}
            <button className="btn-secondary">Save</button>
          </form>
          <form action={actions.remove} className="mt-3"><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-600 hover:underline">Delete connector</button></form>
        </section>

        {c.kind === "REST" && (
          <section className="card p-4">
            <h2 className="text-2xl">Endpoints &amp; mappings</h2>
            <p className="mb-2 text-xs text-stone-500">Placeholders: <code>{"{{vendor.code}}"}</code> <code>{"{{vendor.name}}"}</code> <code>{"{{period.start}}"}</code> <code>{"{{period.end}}"}</code> <code>{"{{period.key}}"}</code></p>
            <ul className="space-y-3 text-sm">{c.endpoints.map((e) => (
              <li key={e.id} className="rounded-xl border border-line p-2">
                <div className="flex justify-between gap-2"><b>{e.name}</b><form action={actions.deleteEndpoint}><input type="hidden" name="id" value={e.id} /><button className="text-xs text-red-600 hover:underline">remove</button></form></div>
                <div className="font-mono text-xs">{e.method} {e.path}</div>
                {e.description && <div className="text-xs text-stone-500">{e.description}</div>}
                {((e.mappings as { path: string; field: string }[]) ?? []).length > 0 && <div className="mt-1 text-xs">{(e.mappings as { path: string; field: string }[]).map((m) => <div key={m.path + m.field}><code>{m.path}</code> → <code>{m.field}</code></div>)}</div>}
              </li>
            ))}</ul>
            <form action={actions.addEndpoint} className="mt-3 space-y-2 border-t border-line/60 pt-3 text-sm">
              <input type="hidden" name="connectorId" value={c.id} />
              <div className="grid grid-cols-3 gap-2"><input name="name" placeholder="Name" className="input col-span-2" required /><select name="method" className="input"><option>GET</option><option>POST</option></select></div>
              <input name="path" placeholder="/suppliers/{{vendor.code}}/metrics?from={{period.start}}" className="input font-mono text-xs" required />
              <input name="description" placeholder="What it returns (helps the AI agent)" className="input" />
              <textarea name="mappings" rows={3} placeholder={"json.path -> field_key [unit]\nparts.accepted -> parts_accepted"} className="input font-mono text-xs" />
              <p className="text-xs text-stone-500">{fieldHint}</p>
              <button className="btn-secondary">Add endpoint</button>
            </form>
          </section>
        )}
      </div>

      <section className="card mt-6 overflow-x-auto">
        <h2 className="px-4 pt-4 text-2xl">Recent syncs</h2>
        <table className="table"><thead><tr><th>When</th><th>Supplier</th><th>Status</th><th>Values</th></tr></thead>
          <tbody>{c.runs.map((r) => <tr key={r.id}><td className="text-xs">{r.startedAt.toISOString().slice(0, 16).replace("T", " ")}</td><td>{r.submission?.vendor?.name ?? "—"} {r.submission?.periodKey}</td><td><StatusBadge status={r.status === "DONE" ? "APPROVED" : r.status === "FAILED" ? "FAILED" : "PROCESSING"} /></td><td className="text-xs">{(r.values as unknown[]).length}</td></tr>)}
            {!c.runs.length && <tr><td colSpan={4} className="text-sm text-stone-500">Syncs that use this connector appear here.</td></tr>}</tbody></table>
      </section>
    </>
  );
}
