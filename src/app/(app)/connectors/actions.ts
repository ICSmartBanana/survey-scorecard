"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { encryptJson, decryptJson } from "@/lib/connectors/crypto";
import { assertPublicUrl } from "@/lib/connectors/ssrf";
import { addDemoConnectors } from "@/lib/connectors/demo-setup";
import { KINDS, AUTHS, str, readConfigAndSecrets, parseMappingsJson, parseEndpointMappings, testConnection } from "@/lib/connectors/manage";
import type { ConnectorConfig, ConnectorSecrets } from "@/lib/connectors/auth";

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
  if (f.has("mappingsJson")) config.mappings = parseMappingsJson(str(f, "mappingsJson"));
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
  const mappings = parseEndpointMappings(str(f, "mappings"));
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
  await testConnection(c, vendor, u.org.name);
  revalidatePath(`/connectors/${c.id}`);
}

export async function setupDemoConnectors() {
  const u = await requireUser("integrations.manage");
  await addDemoConnectors(u.orgId, u.id);
  await audit(u.orgId, u.id, "connector.demo_added", "Connector");
  revalidatePath("/connectors");
}
