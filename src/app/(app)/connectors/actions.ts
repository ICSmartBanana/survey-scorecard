"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { encryptJson, decryptJson } from "@/lib/connectors/crypto";
import { assertPublicUrl } from "@/lib/connectors/ssrf";
import { restCall, McpClient, askAgent } from "@/lib/connectors/clients";
import { addDemoConnectors } from "@/lib/connectors/demo-setup";
import type { ConnectorConfig, ConnectorSecrets } from "@/lib/connectors/auth";
import type { SyncContext } from "@/lib/connectors/template";

const KINDS = ["REST", "MCP", "AGENT"];
const AUTHS = ["NONE", "API_KEY", "BEARER", "BASIC", "OAUTH2_CC", "OAUTH2_AC"];
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function readConfigAndSecrets(f: FormData, prev?: { config: ConnectorConfig; secrets: ConnectorSecrets }) {
  const config: ConnectorConfig = { ...(prev?.config ?? {}) };
  for (const k of ["description", "apiKeyHeader", "apiKeyQuery", "tokenUrl", "authorizeUrl", "clientId", "scopes", "audience"] as const) {
    if (f.has(k)) { const v = str(f, k); if (v) config[k] = v; else delete config[k]; }
  }
  if (f.has("agentProtocol")) config.agentProtocol = str(f, "agentProtocol") === "http" ? "http" : "a2a";
  const secrets: ConnectorSecrets = { ...(prev?.secrets ?? {}) };
  for (const k of ["apiKey", "token", "username", "password", "clientSecret"] as const) { const v = str(f, k); if (v) secrets[k] = v; } // blank = keep existing
  return { config, secrets };
}

export async function createConnector(_: unknown, f: FormData): Promise<{ error?: string }> {
  const u = await requireUser("integrations.manage");
  const kind = str(f, "kind"), authType = str(f, "authType"), baseUrl = str(f, "baseUrl"), name = str(f, "name");
  if (!KINDS.includes(kind) || !AUTHS.includes(authType) || !name) return { error: "Fill in name, type and authentication." };
  try { await assertPublicUrl(baseUrl); } catch (e) { return { error: (e as Error).message }; }
  const { config, secrets } = readConfigAndSecrets(f);
  const c = await db.connector.create({ data: { orgId: u.orgId, name, kind, baseUrl, authType, config: config as Prisma.InputJsonValue, secrets: encryptJson(secrets), createdById: u.id } });
  await audit(u.orgId, u.id, "connector.created", "Connector", c.id, { name, kind, authType });
  redirect(`/connectors/${c.id}`);
}

export async function updateConnector(f: FormData) {
  const u = await requireUser("integrations.manage");
  const c = await db.connector.findFirstOrThrow({ where: { id: str(f, "id"), orgId: u.orgId } });
  const baseUrl = str(f, "baseUrl") || c.baseUrl;
  await assertPublicUrl(baseUrl);
  const { config, secrets } = readConfigAndSecrets(f, { config: c.config as ConnectorConfig, secrets: decryptJson<ConnectorSecrets>(c.secrets) });
  if (f.has("mappingsJson")) {
    try { const m = JSON.parse(str(f, "mappingsJson") || "[]"); if (!Array.isArray(m)) throw new Error(); config.mappings = m; } catch { throw new Error("Mappings must be a JSON array"); }
  }
  await db.connector.update({ where: { id: c.id }, data: { name: str(f, "name") || c.name, baseUrl, status: str(f, "status") || c.status, config: config as Prisma.InputJsonValue, secrets: encryptJson(secrets) } });
  await audit(u.orgId, u.id, "connector.updated", "Connector", c.id);
  revalidatePath(`/connectors/${c.id}`);
}

export async function deleteConnector(f: FormData) {
  const u = await requireUser("integrations.manage");
  await db.connector.deleteMany({ where: { id: str(f, "id"), orgId: u.orgId } });
  await audit(u.orgId, u.id, "connector.deleted", "Connector", str(f, "id"));
  redirect("/connectors");
}

export async function addEndpoint(f: FormData) {
  const u = await requireUser("integrations.manage");
  const c = await db.connector.findFirstOrThrow({ where: { id: str(f, "connectorId"), orgId: u.orgId } });
  const mappings = str(f, "mappings").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [path, rest] = l.split("->").map((x) => x.trim());
    const [field, unit] = (rest ?? "").split(/\s+/);
    return { path, field, ...(unit ? { unit } : {}) };
  }).filter((m) => m.path && m.field);
  await db.connectorEndpoint.create({ data: { connectorId: c.id, name: str(f, "name"), method: str(f, "method") === "POST" ? "POST" : "GET", path: str(f, "path"), description: str(f, "description") || null, mappings } });
  revalidatePath(`/connectors/${c.id}`);
}

export async function deleteEndpoint(f: FormData) {
  const u = await requireUser("integrations.manage");
  const ep = await db.connectorEndpoint.findFirstOrThrow({ where: { id: str(f, "id"), connector: { orgId: u.orgId } } });
  await db.connectorEndpoint.delete({ where: { id: ep.id } });
  revalidatePath(`/connectors/${ep.connectorId}`);
}

/** Test: REST calls the first endpoint for a sample vendor; MCP lists tools; agents get a hello. */
export async function testConnector(f: FormData) {
  const u = await requireUser("integrations.manage");
  const c = await db.connector.findFirstOrThrow({ where: { id: str(f, "id"), orgId: u.orgId }, include: { endpoints: true } });
  const vendor = await db.vendor.findFirst({ where: { orgId: u.orgId, code: { not: null } } }) ?? await db.vendor.findFirst({ where: { orgId: u.orgId } });
  const now = new Date(), qs = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3 - 3, 1)), qe = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 0));
  const ctx: SyncContext = { vendor: { name: vendor?.name ?? "Sample", code: vendor?.code ?? "", id: vendor?.id ?? "" }, period: { key: "test", start: qs.toISOString().slice(0, 10), end: qe.toISOString().slice(0, 10) }, org: { name: u.org.name } };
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
  revalidatePath(`/connectors/${c.id}`);
}

export async function setupDemoConnectors() {
  const u = await requireUser("integrations.manage");
  await addDemoConnectors(u.orgId, u.id);
  await audit(u.orgId, u.id, "connector.demo_added", "Connector");
  revalidatePath("/connectors");
}
