import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { encryptJson } from "./crypto";
import { DEMO } from "../demo-systems";
import { seedDictionary } from "../starter";
import { SUPPLIER_QUALITY, CUSTOMER_NPS } from "../gallery";

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const VENDOR_CODES: Record<string, string> = { "Northwind Castings": "NW-102", "Zenith Plastics": "ZP-221", "Kaveri Logistics": "KL-310", "Bluepeak Electronics": "BP-415" };

/** Creates the three demo connectors (REST+OAuth2, MCP, A2A agent) for an org. Idempotent by name. */
export async function addDemoConnectors(orgId: string, createdById?: string | null) {
  const base = appUrl();
  const existing = new Set((await db.connector.findMany({ where: { orgId }, select: { name: true } })).map((c) => c.name));
  if (!existing.has("Acme Quality System")) {
    await db.connector.create({ data: {
      orgId, createdById, name: "Acme Quality System", kind: "REST", baseUrl: `${base}/api/demo/qms`, authType: "OAUTH2_CC",
      config: { description: "Incoming inspection, deliveries, PPAP status per supplier (demo QMS).", tokenUrl: `${base}/api/demo/oauth/token`, authorizeUrl: `${base}/api/demo/oauth/authorize`, clientId: DEMO.clientId, scopes: "quality.read" },
      secrets: encryptJson({ clientSecret: DEMO.clientSecret }),
      endpoints: { create: [
        { name: "Supplier quality", method: "GET", path: "/suppliers/{{vendor.code}}/quality?from={{period.start}}&to={{period.end}}", description: "Parts contracted/delivered/accepted/rejected, PPM, on-time delivery, PPAP status for one supplier and period.",
          mappings: [
            { path: "parts.contracted", field: "parts_contracted" }, { path: "parts.delivered", field: "parts_delivered" },
            { path: "parts.accepted", field: "parts_accepted" }, { path: "parts.rejected", field: "parts_rejected" },
            { path: "on_time_delivery_pct", field: "on_time_delivery_pct" }, { path: "ppap.status", field: "ppap_status" },
          ] },
        { name: "Supplier list", method: "GET", path: "/suppliers", description: "All suppliers and their codes.", mappings: [] },
      ] },
    } });
  }
  if (!existing.has("Acme Vendor Management")) {
    await db.connector.create({ data: {
      orgId, createdById, name: "Acme Vendor Management", kind: "MCP", baseUrl: `${base}/api/demo/mcp`, authType: "BEARER",
      config: { description: "MCP server: supplier scorecards — audits, open CAPAs, contract value, risk tier (demo VMS).", mappings: [
        { tool: "get_supplier_scorecard", args: { supplier_code: "{{vendor.code}}", from: "{{period.start}}", to: "{{period.end}}" }, path: "audit_score", field: "audit_score" },
        { tool: "get_supplier_scorecard", args: { supplier_code: "{{vendor.code}}", from: "{{period.start}}", to: "{{period.end}}" }, path: "open_capa", field: "open_capa" },
      ] } as Prisma.InputJsonValue,
      secrets: encryptJson({ token: DEMO.mcpToken }),
    } });
  }
  if (!existing.has("Procurement Assistant")) {
    await db.connector.create({ data: {
      orgId, createdById, name: "Procurement Assistant", kind: "AGENT", baseUrl: `${base}/api/demo/agent`, authType: "NONE",
      config: { description: "A2A agent that knows how buyers rate each supplier's responsiveness (1-5).", agentProtocol: "a2a", mappings: [
        { question: "How do buyers rate the responsiveness of supplier {{vendor.code}} ({{vendor.name}}) on a 1-5 scale? Start your reply with the number.", field: "responsiveness_rating" },
      ] } as Prisma.InputJsonValue,
    } });
  }
}

export const DEMO_ERP_NAME = "Northwind ERP";

/**
 * A supplier-owned demo connector: the vendor's own ERP (REST, API key) mapped to the vendor-answered
 * questions of the supplier quality review. Idempotent per vendor + name.
 */
export async function addDemoVendorConnector(orgId: string, vendorId: string, createdById?: string | null, name = DEMO_ERP_NAME) {
  const existing = await db.connector.findFirst({ where: { orgId, vendorId, name } });
  if (existing) return existing;
  return db.connector.create({ data: {
    orgId, vendorId, createdById, name, kind: "REST", baseUrl: `${appUrl()}/api/demo/erp`, authType: "API_KEY",
    config: { description: "Our ERP: deliveries, shipped parts and on-time performance per customer (demo).", apiKeyHeader: "x-api-key" },
    secrets: encryptJson({ apiKey: DEMO.erpApiKey }),
    endpoints: { create: [
      { name: "Delivery KPIs", method: "GET", path: "/suppliers/{{vendor.code}}/kpis?from={{period.start}}&to={{period.end}}", description: "Parts shipped and on-time delivery % for the period.",
        mappings: [{ path: "deliveries.on_time_pct", field: "on_time_delivery_pct" }, { path: "deliveries.parts_shipped", field: "parts_delivered" }] },
    ] },
  } });
}

const hasQuestion = (def: unknown, key: string) => ((def as { sections?: { questions?: { key: string }[] }[] })?.sections ?? []).some((s) => (s.questions ?? []).some((q) => q.key === key));

/** Adds connectors, dictionary, vendor codes, a system-data survey and a public NPS survey to the demo org. */
export async function ensureDemoExtras(orgId: string) {
  await seedDictionary(orgId);
  for (const [name, code] of Object.entries(VENDOR_CODES)) await db.vendor.updateMany({ where: { orgId, name, code: null }, data: { code } });
  const owner = await db.user.findFirst({ where: { orgId, role: "OWNER" } });
  await addDemoConnectors(orgId, owner?.id);

  // Framework parameters that use system data (skipped automatically where a template lacks the inputs).
  const perf = await db.parameterGroup.findUnique({ where: { orgId_key: { orgId, key: "performance" } } });
  const gov = await db.parameterGroup.findUnique({ where: { orgId_key: { orgId, key: "governance" } } });
  for (const p of [
    { key: "acceptance_rate", name: "Incoming quality acceptance", groupId: perf?.id, weight: 2, expression: "acceptance_rate", unit: "%", scoring: { method: "linear", min: 90, max: 100, higherIsBetter: true } },
    { key: "audit", name: "Supplier audit score", groupId: gov?.id, weight: 1, expression: "audit_score", scoring: { method: "linear", min: 50, max: 100, higherIsBetter: true } },
    { key: "capa", name: "Open corrective actions", groupId: gov?.id, weight: 1, expression: "open_capas", scoring: { method: "bands", higherIsBetter: false, bands: [{ gte: 0, score: 100 }, { gte: 2, score: 70 }, { gte: 5, score: 30 }, { gte: 1e9, score: 0 }] } },
  ]) await db.parameter.upsert({ where: { orgId_key: { orgId, key: p.key } }, create: { orgId, ...p, scoring: p.scoring as Prisma.InputJsonValue }, update: {} });

  const sq = await db.template.findFirst({ where: { orgId, name: "Supplier quality review" }, include: { versions: { orderBy: { version: "desc" } } } });
  if (sq) {
    // Live demo orgs created before the supplier-reported questions existed: publish a new version and move the campaign to it.
    const latest = sq.versions.find((v) => v.published);
    if (latest && !hasQuestion(latest.definition, "supplier_on_time_delivery")) {
      const v = await db.templateVersion.create({ data: { templateId: sq.id, version: (sq.versions[0]?.version ?? 0) + 1, definition: SUPPLIER_QUALITY as unknown as Prisma.InputJsonValue, published: true } });
      await db.campaign.updateMany({ where: { orgId, name: "Quarterly supplier quality review", templateVersionId: { in: sq.versions.map((x) => x.id) } }, data: { templateVersionId: v.id } });
    }
  }
  if (!sq) {
    const t = await db.template.create({ data: { orgId, name: "Supplier quality review", description: "Quality data from our systems (QMS, VMS, procurement agent) + the supplier's view." } });
    const v = await db.templateVersion.create({ data: { templateId: t.id, version: 1, definition: SUPPLIER_QUALITY as unknown as Prisma.InputJsonValue, published: true } });
    const vendors = await db.vendor.findMany({ where: { orgId } });
    await db.campaign.create({ data: { orgId, templateVersionId: v.id, name: "Quarterly supplier quality review", frequency: "QUARTERLY", startDate: new Date("2026-10-01T00:00:00Z"), dueDays: 21, reminderDays: [7, 3, 1], createdById: owner?.id, vendors: { create: vendors.map((x) => ({ vendorId: x.id })) } } });
  }

  const northwind = await db.vendor.findFirst({ where: { orgId, name: "Northwind Castings" } });
  if (northwind) await addDemoVendorConnector(orgId, northwind.id, (await db.user.findFirst({ where: { orgId, vendorId: northwind.id, role: "VENDOR_ADMIN" } }))?.id ?? null);

  if (!(await db.template.findFirst({ where: { orgId, name: "Customer satisfaction (NPS)" } }))) {
    const t = await db.template.create({ data: { orgId, name: "Customer satisfaction (NPS)", description: "Tell us how we're doing — takes 2 minutes." } });
    const v = await db.templateVersion.create({ data: { templateId: t.id, version: 1, definition: CUSTOMER_NPS as unknown as Prisma.InputJsonValue, published: true } });
    const c = await db.campaign.create({ data: { orgId, templateVersionId: v.id, name: "Customer satisfaction pulse", frequency: "ONCE", startDate: new Date("2026-11-01T00:00:00Z"), collector: "PUBLIC", publicToken: crypto.randomBytes(12).toString("base64url"), reminderDays: [], createdById: owner?.id } });
    // Sample responses so Results has something to show.
    let seed = 11; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    const reasons = ["Great quality, slower support.", "Fast delivery!", "Pricing went up this year.", "Support team is excellent.", "Reliable as always.", "Had a delayed order once."];
    for (let i = 0; i < 18; i++) {
      const nps = Math.min(10, Math.max(0, Math.round(5 + r() * 6 + (r() > 0.7 ? -3 : 0))));
      const answers = {
        nps, nps_reason: pick(reasons),
        aspects: { quality: pick(["4", "5", "5", "3"]), price: pick(["2", "3", "3", "4"]), support: pick(["3", "4", "5"]), delivery: pick(["4", "5", "3"]) },
        priorities: pick([["quality", "price", "speed", "service"], ["price", "quality", "service", "speed"], ["quality", "service", "price", "speed"]]),
        heard_from: pick(["search", "friend", "event", "__other"]), heard_from__other: pick(["Trade magazine", "Podcast", "Trade magazine", "Supplier fair"]), stars: pick([4, 5, 3, 4, 5]),
      };
      const at = new Date(Date.UTC(2026, 10, 2 + i));
      await db.submission.create({ data: { orgId, campaignId: c.id, vendorId: null, periodKey: `PUB-${crypto.randomBytes(6).toString("hex")}`, periodStart: at, periodEnd: at, dueDate: new Date(Date.UTC(2027, 0, 1)), status: "SUBMITTED", submittedAt: at, accessToken: crypto.randomBytes(24).toString("base64url"), answers, answerMeta: {}, remindersSent: [], respondent: i % 3 ? { name: null, email: null, vars: { source: pick(["email", "qr"]) } } : { name: pick(["Dana K.", "Luis M.", "Ama O."]), email: null, vars: {} } } });
    }
  }
}
