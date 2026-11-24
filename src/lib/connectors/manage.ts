/**
 * Shared connector management used by both the admin "Connected systems" pages and the supplier portal:
 * form parsing, endpoint mapping parsing and the connection test. Callers do their own permission
 * and ownership checks before calling these.
 */
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { restCall, McpClient, askAgent } from "./clients";
import type { ConnectorConfig, ConnectorSecrets } from "./auth";
import type { SyncContext } from "./template";

export const KINDS = ["REST", "MCP", "AGENT"];
export const AUTHS = ["NONE", "API_KEY", "BEARER", "BASIC", "OAUTH2_CC", "OAUTH2_AC"];
export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export function readConfigAndSecrets(f: FormData, prev?: { config: ConnectorConfig; secrets: ConnectorSecrets }) {
  const config: ConnectorConfig = { ...(prev?.config ?? {}) };
  for (const k of ["description", "apiKeyHeader", "apiKeyQuery", "tokenUrl", "authorizeUrl", "clientId", "scopes", "audience"] as const) {
    if (f.has(k)) { const v = str(f, k); if (v) config[k] = v; else delete config[k]; }
  }
  if (f.has("agentProtocol")) config.agentProtocol = str(f, "agentProtocol") === "http" ? "http" : "a2a";
  const secrets: ConnectorSecrets = { ...(prev?.secrets ?? {}) };
  for (const k of ["apiKey", "token", "username", "password", "clientSecret"] as const) { const v = str(f, k); if (v) secrets[k] = v; } // blank = keep existing
  return { config, secrets };
}

/** Parses the fixed-mappings JSON of MCP / agent connectors. Throws on invalid input. */
export function parseMappingsJson(raw: string): NonNullable<ConnectorConfig["mappings"]> {
  let m: unknown;
  try { m = JSON.parse(raw || "[]"); } catch { throw new Error("Mappings must be a JSON array"); }
  if (!Array.isArray(m) || m.some((x) => !x || typeof x !== "object" || typeof (x as { field?: unknown }).field !== "string")) throw new Error("Mappings must be a JSON array of objects with a \"field\"");
  return m as NonNullable<ConnectorConfig["mappings"]>;
}

/** "json.path -> field_key [unit]" per line → [{ path, field, unit? }] */
export function parseEndpointMappings(text: string) {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [path, rest] = l.split("->").map((x) => x.trim());
    const [field, unit] = (rest ?? "").split(/\s+/);
    return { path, field, ...(unit ? { unit } : {}) };
  }).filter((m) => m.path && m.field);
}

/** Last full quarter, used as the sample period for connection tests. */
export function samplePeriod(now = new Date()) {
  const qs = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3 - 3, 1));
  const qe = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 0));
  return { key: "test", start: qs.toISOString().slice(0, 10), end: qe.toISOString().slice(0, 10) };
}

type TestableConnector = Parameters<typeof restCall>[0] & { id: string; kind: string; endpoints: { method: string; path: string }[] };

/** Test: REST calls the first endpoint for a sample vendor; MCP lists tools; agents get a hello. Stores the result. */
export async function testConnection(c: TestableConnector, vendor: { name: string; code: string | null; id: string } | null, orgName: string) {
  const ctx: SyncContext = { vendor: { name: vendor?.name ?? "Sample", code: vendor?.code ?? "", id: vendor?.id ?? "" }, period: samplePeriod(), org: { name: orgName } };
  let result: Record<string, unknown>;
  try {
    if (c.kind === "REST") {
      const ep = c.endpoints[0];
      const r = await restCall(c, { method: ep?.method ?? "GET", path: ep?.path ?? "/" }, ctx);
      result = { ok: r.ok, summary: `${ep?.method ?? "GET"} ${r.url} → HTTP ${r.status}`, sample: r.data };
    } else if (c.kind === "MCP") {
      const tools = await (await new McpClient(c).init()).listTools();
      result = { ok: true, summary: `Connected. ${tools.length} tools: ${tools.map((t) => t.name).join(", ")}`, sample: tools };
    } else {
      const a = await askAgent(c, `Hello! In one sentence, what can you tell me about supplier ${ctx.vendor.code || ctx.vendor.name}?`, { vendor: ctx.vendor });
      result = { ok: true, summary: "Agent replied.", sample: a };
    }
  } catch (e) { result = { ok: false, summary: (e as Error).message }; }
  await db.connector.update({ where: { id: c.id }, data: { lastTestedAt: new Date(), lastTestResult: { ok: Boolean(result.ok), summary: String(result.summary), sample: JSON.stringify(result.sample ?? null).slice(0, 4000) } as Prisma.InputJsonValue } });
  return result;
}
