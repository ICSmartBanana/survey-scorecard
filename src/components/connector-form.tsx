"use client";
import { useActionState, useState } from "react";

const AUTH: Record<string, string> = { NONE: "None", API_KEY: "API key", BEARER: "Bearer token", BASIC: "Username & password", OAUTH2_CC: "OAuth 2 — client credentials (server-to-server)", OAUTH2_AC: "OAuth 2 — sign in & approve (authorization code)" };

type CreateAction = (prev: { error?: string }, f: FormData) => Promise<{ error?: string }>;

/** "Connect a system" form shared by the admin Connected systems page and the supplier portal. */
export function ConnectorForm({ create, namePlaceholder = "e.g. SAP QM, Supplier portal MCP" }: { create: CreateAction; namePlaceholder?: string }) {
  const [state, action, pending] = useActionState(create, {});
  const [kind, setKind] = useState("REST");
  const [auth, setAuth] = useState("API_KEY");
  return (
    <form action={action} className="card grid gap-3 p-4 md:grid-cols-2">
      <div className="font-hand text-2xl md:col-span-2">Connect a system</div>
      <div className="md:col-span-2 grid gap-2 sm:grid-cols-3">
        {[["REST", "REST API", "Any HTTP/JSON API — ERP, QMS, PLM, utilities…"], ["MCP", "MCP server", "Any Model Context Protocol server; the agent uses its tools."], ["AGENT", "AI agent", "Another agent (A2A protocol or simple HTTP) the data agent can ask."]].map(([v, t, d]) => (
          <label key={v} className={`cursor-pointer rounded-xl border p-3 text-sm ${kind === v ? "border-brand-500 bg-mint/40" : "border-line bg-white"}`}>
            <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} className="mr-1.5" /><b>{t}</b><div className="mt-1 text-xs text-stone-500">{d}</div>
          </label>
        ))}
      </div>
      <div><label className="label">Name</label><input name="name" className="input" placeholder={namePlaceholder} required /></div>
      <div><label className="label">{kind === "REST" ? "Base URL" : kind === "MCP" ? "MCP server URL" : "Agent URL"}</label><input name="baseUrl" className="input" placeholder="https://…" required /></div>
      <div className="md:col-span-2"><label className="label">What does it hold? (helps the AI agent)</label><input name="description" className="input" placeholder="e.g. Incoming inspection results and deliveries per supplier" /></div>
      {kind === "AGENT" && <div><label className="label">Protocol</label><select name="agentProtocol" className="input"><option value="a2a">A2A (Agent2Agent, JSON-RPC)</option><option value="http">Simple HTTP (POST question → answer)</option></select></div>}
      <div><label className="label">Authentication</label><select name="authType" value={auth} onChange={(e) => setAuth(e.target.value)} className="input">{Object.entries(AUTH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      {auth === "API_KEY" && <><div><label className="label">API key</label><input name="apiKey" type="password" className="input" /></div><div><label className="label">Header name (default x-api-key)</label><input name="apiKeyHeader" className="input" placeholder="x-api-key" /></div></>}
      {auth === "BEARER" && <div><label className="label">Token</label><input name="token" type="password" className="input" /></div>}
      {auth === "BASIC" && <><div><label className="label">Username</label><input name="username" className="input" /></div><div><label className="label">Password</label><input name="password" type="password" className="input" /></div></>}
      {(auth === "OAUTH2_CC" || auth === "OAUTH2_AC") && <>
        <div><label className="label">Token URL</label><input name="tokenUrl" className="input" placeholder="https://idp.example.com/oauth/token" required /></div>
        {auth === "OAUTH2_AC" && <div><label className="label">Authorize URL</label><input name="authorizeUrl" className="input" placeholder="https://idp.example.com/oauth/authorize" required /></div>}
        <div><label className="label">Client ID</label><input name="clientId" className="input" required /></div>
        <div><label className="label">Client secret</label><input name="clientSecret" type="password" className="input" /></div>
        <div><label className="label">Scopes</label><input name="scopes" className="input" placeholder="read" /></div>
      </>}
      <p className="text-xs text-stone-500 md:col-span-2">Credentials are encrypted at rest and only used for read-only requests. Internal network addresses are blocked.</p>
      {state.error && <p className="text-sm text-red-700 md:col-span-2">{state.error}</p>}
      <div className="md:col-span-2"><button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save connector"}</button></div>
    </form>
  );
}
