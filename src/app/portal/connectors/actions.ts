"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireVendorUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { encryptJson, decryptJson } from "@/lib/connectors/crypto";
import { assertPublicUrl } from "@/lib/connectors/ssrf";
import { addDemoVendorConnector } from "@/lib/connectors/demo-setup";
import { DEMO_SUPPLIERS } from "@/lib/demo-systems";
import { KINDS, AUTHS, str, readConfigAndSecrets, parseMappingsJson, parseEndpointMappings, testConnection } from "@/lib/connectors/manage";
import type { ConnectorConfig, ConnectorSecrets } from "@/lib/connectors/auth";

/**
 * Supplier-portal connectors. Only vendor admins, and every call re-checks that the connector belongs to
 * the signed-in user's own vendor (orgId + vendorId) — never trust ids from the form.
 */
const vendorAdmin = () => requireVendorUser("vendor.integrations.manage");
type VendorAdmin = Awaited<ReturnType<typeof vendorAdmin>>;
const own = (u: VendorAdmin, id: string) => db.connector.findFirstOrThrow({ where: { id, orgId: u.orgId, vendorId: u.vendorId }, include: { endpoints: true } });
const page = (id: string) => `/portal/connectors/${id}`;

export async function createVendorConnector(_: unknown, f: FormData): Promise<{ error?: string }> {
  const u = await vendorAdmin();
  const kind = str(f, "kind"), authType = str(f, "authType"), baseUrl = str(f, "baseUrl"), name = str(f, "name");
  if (!KINDS.includes(kind) || !AUTHS.includes(authType) || !name) return { error: "Fill in name, type and authentication." };
  try { await assertPublicUrl(baseUrl); } catch (e) { return { error: (e as Error).message }; }
  const { config, secrets } = readConfigAndSecrets(f);
  const c = await db.connector.create({ data: { orgId: u.orgId, vendorId: u.vendorId, name, kind, baseUrl, authType, config: config as Prisma.InputJsonValue, secrets: encryptJson(secrets), createdById: u.id } });
  await audit(u.orgId, u.id, "connector.created", "Connector", c.id, { name, kind, authType, vendorId: u.vendorId });
  redirect(page(c.id));
}

export async function updateVendorConnector(f: FormData) {
  const u = await vendorAdmin();
  const c = await own(u, str(f, "id"));
  const baseUrl = str(f, "baseUrl") || c.baseUrl;
  await assertPublicUrl(baseUrl);
  const { config, secrets } = readConfigAndSecrets(f, { config: c.config as ConnectorConfig, secrets: decryptJson<ConnectorSecrets>(c.secrets) });
  if (f.has("mappingsJson")) config.mappings = parseMappingsJson(str(f, "mappingsJson"));
  const status = str(f, "status");
  await db.connector.update({ where: { id: c.id }, data: { name: str(f, "name") || c.name, baseUrl, status: status === "PAUSED" || status === "ACTIVE" ? status : c.status, config: config as Prisma.InputJsonValue, secrets: encryptJson(secrets) } });
  await audit(u.orgId, u.id, "connector.updated", "Connector", c.id, { vendorId: u.vendorId });
  revalidatePath(page(c.id));
}

export async function deleteVendorConnector(f: FormData) {
  const u = await vendorAdmin();
  const c = await own(u, str(f, "id"));
  await db.connector.delete({ where: { id: c.id } });
  await audit(u.orgId, u.id, "connector.deleted", "Connector", c.id, { vendorId: u.vendorId });
  redirect("/portal/connectors");
}

export async function addVendorEndpoint(f: FormData) {
  const u = await vendorAdmin();
  const c = await own(u, str(f, "connectorId"));
  await db.connectorEndpoint.create({ data: { connectorId: c.id, name: str(f, "name"), method: str(f, "method") === "POST" ? "POST" : "GET", path: str(f, "path"), description: str(f, "description") || null, mappings: parseEndpointMappings(str(f, "mappings")) } });
  revalidatePath(page(c.id));
}

export async function deleteVendorEndpoint(f: FormData) {
  const u = await vendorAdmin();
  const ep = await db.connectorEndpoint.findFirstOrThrow({ where: { id: str(f, "id"), connector: { orgId: u.orgId, vendorId: u.vendorId } } });
  await db.connectorEndpoint.delete({ where: { id: ep.id } });
  revalidatePath(page(ep.connectorId));
}

export async function testVendorConnector(f: FormData) {
  const u = await vendorAdmin();
  const c = await own(u, str(f, "id"));
  const vendor = await db.vendor.findFirstOrThrow({ where: { id: u.vendorId, orgId: u.orgId } });
  await testConnection(c, vendor, u.org.name);
  revalidatePath(page(c.id));
}

/** Demo org only: connect the built-in demo ERP for this supplier. */
export async function setupDemoErp() {
  const u = await vendorAdmin();
  const vendor = await db.vendor.findFirstOrThrow({ where: { id: u.vendorId, orgId: u.orgId } });
  if (!vendor.code || !DEMO_SUPPLIERS[vendor.code]) return;
  const c = await addDemoVendorConnector(u.orgId, vendor.id, u.id, `${vendor.name.split(" ")[0]} ERP`);
  await audit(u.orgId, u.id, "connector.demo_added", "Connector", c.id, { vendorId: u.vendorId });
  revalidatePath("/portal/connectors");
}
