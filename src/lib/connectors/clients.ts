/** Transport clients for the three connector kinds: REST, MCP (Streamable HTTP) and agents (A2A or plain HTTP). */
import crypto from "node:crypto";
import { assertPublicUrl } from "./ssrf";
import { authFor } from "./auth";
import { interpolate, interpolateDeep, type SyncContext } from "./template";

type Conn = { id: string; baseUrl: string; authType: string; config: unknown; secrets: string | null };
const MAX_BYTES = 250_000;

async function readBody(r: Response) {
  const text = (await r.text()).slice(0, MAX_BYTES);
  try { return JSON.parse(text) as unknown; } catch { return text; }
}

function join(base: string, path: string) {
  if (/^https?:\/\//i.test(path)) {
    // Absolute URLs must stay on the connector's host.
    const b = new URL(base), p = new URL(path);
    if (b.host !== p.host) throw new Error("Endpoint must be on the connector's host");
    return p.toString();
  }
  return base.replace(/\/+$/, "") + "/" + path.replace(/^\/+/, "");
}

export async function restCall(c: Conn, req: { method?: string; path: string; query?: Record<string, unknown>; body?: unknown }, ctx?: SyncContext) {
  const path = ctx ? interpolate(req.path, ctx, true) : req.path;
  const url = await assertPublicUrl(join(c.baseUrl, path));
  const auth = await authFor(c);
  for (const [k, v] of Object.entries({ ...auth.query, ...(req.query ?? {}) })) if (v !== undefined && v !== null) url.searchParams.set(k, ctx ? interpolate(String(v), ctx) : String(v));
  const method = (req.method ?? "GET").toUpperCase();
  const r = await fetch(url, {
    method, redirect: "manual", signal: AbortSignal.timeout(12000),
    headers: { accept: "application/json", ...auth.headers, ...(req.body !== undefined ? { "content-type": "application/json" } : {}) },
    body: req.body !== undefined ? JSON.stringify(ctx ? interpolateDeep(req.body, ctx) : req.body) : undefined,
  });
  const data = await readBody(r);
  const shown = new URL(url); if (auth.query) for (const k of Object.keys(auth.query)) shown.searchParams.set(k, "•••");
  return { ok: r.ok, status: r.status, url: shown.toString(), data };
}

/** Minimal MCP client over Streamable HTTP (JSON or SSE responses). */
export class McpClient {
  private session?: string;
  private id = 0;
  constructor(private c: Conn) {}
  private async rpc(method: string, params?: unknown, notify = false): Promise<unknown> {
    const url = await assertPublicUrl(this.c.baseUrl);
    const auth = await authFor(this.c);
    const r = await fetch(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...auth.headers, ...(this.session ? { "mcp-session-id": this.session } : {}) },
      body: JSON.stringify(notify ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id: ++this.id, method, params }),
    });
    const sid = r.headers.get("mcp-session-id");
    if (sid) this.session = sid;
    if (notify) return null;
    if (!r.ok) throw new Error(`MCP ${method} failed: HTTP ${r.status}`);
    const ct = r.headers.get("content-type") ?? "";
    let msg: { result?: unknown; error?: { message: string } };
    if (ct.includes("text/event-stream")) {
      const text = (await r.text()).slice(0, MAX_BYTES);
      const datas = text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
      msg = JSON.parse(datas.find((d) => d.includes('"id"')) ?? datas.at(-1) ?? "{}");
    } else msg = (await r.json()) as typeof msg;
    if (msg.error) throw new Error(`MCP ${method}: ${msg.error.message}`);
    return msg.result;
  }
  async init() {
    await this.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "assay", version: "1.0" } });
    await this.rpc("notifications/initialized", {}, true);
    return this;
  }
  async listTools() { return ((await this.rpc("tools/list", {})) as { tools: { name: string; description?: string; inputSchema?: unknown }[] }).tools ?? []; }
  async callTool(name: string, args: Record<string, unknown>) {
    const res = (await this.rpc("tools/call", { name, arguments: args })) as { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean };
    if (res.isError) throw new Error(`Tool ${name} returned an error: ${res.content?.map((c) => c.text).join(" ")}`);
    if (res.structuredContent !== undefined) return res.structuredContent;
    const text = (res.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
    try { return JSON.parse(text) as unknown; } catch { return text; }
  }
}

/** Ask another AI agent. A2A: JSON-RPC message/send; http: POST {question, context} -> {answer}. */
export async function askAgent(c: Conn, question: string, context?: Record<string, unknown>): Promise<string> {
  const cfg = (c.config ?? {}) as { agentProtocol?: string };
  const url = await assertPublicUrl(c.baseUrl);
  const auth = await authFor(c);
  if (cfg.agentProtocol === "http") {
    const r = await fetch(url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(30000), headers: { "content-type": "application/json", accept: "application/json", ...auth.headers }, body: JSON.stringify({ question, context }) });
    const d = await readBody(r);
    if (!r.ok) throw new Error(`Agent HTTP ${r.status}`);
    return typeof d === "string" ? d : String((d as { answer?: unknown }).answer ?? JSON.stringify(d));
  }
  const r = await fetch(url, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(30000), headers: { "content-type": "application/json", accept: "application/json", ...auth.headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: "message/send", params: { message: { role: "user", messageId: crypto.randomUUID(), kind: "message", parts: [{ kind: "text", text: question }, ...(context ? [{ kind: "data", data: context }] : [])] } } }),
  });
  const d = (await readBody(r)) as { result?: { parts?: { kind: string; text?: string }[]; artifacts?: { parts: { kind: string; text?: string }[] }[]; status?: { message?: { parts?: { kind: string; text?: string }[] } } }; error?: { message: string } };
  if (!r.ok || d.error) throw new Error(`Agent error: ${d.error?.message ?? `HTTP ${r.status}`}`);
  const res = d.result ?? {};
  const parts = [...(res.parts ?? []), ...(res.artifacts ?? []).flatMap((a) => a.parts), ...(res.status?.message?.parts ?? [])];
  return parts.filter((p) => p.kind === "text").map((p) => p.text).join("\n").trim();
}
