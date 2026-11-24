import { db } from "./db";
import type { Prisma } from "@prisma/client";
import type { Scoring, TemplateDefinition } from "./types";

/** Editable starter content so a new org sees a working framework in minutes. */
export const STARTER_TEMPLATE: TemplateDefinition = {
  sections: [
    {
      id: "energy", title: "Energy & emissions", description: "Upload your electricity bill first — we'll pre-fill the numbers for you.",
      questions: [
        {
          key: "electricity_bill", label: "Electricity bill(s) for the period", type: "file", accept: ["pdf", "jpg", "jpeg", "png"], multiple: true,
          help: "PDF or a clear photo of the bill.",
          extraction: {
            documentType: "Electricity bill",
            instructions: "If there are several meters, sum the units consumed.",
            fields: [
              { key: "account_name", label: "Account holder / consumer name", type: "string" },
              { key: "billing_period_end", label: "Billing period end date (or bill date)", type: "date" },
              { key: "kwh", label: "Units consumed in kWh", type: "number", required: true, prefill: "electricity_kwh" },
              { key: "renewable_kwh", label: "Renewable / green energy units in kWh (0 if not stated)", type: "number", prefill: "renewable_kwh" },
              { key: "substation", label: "Substation or feeder name", type: "string", prefill: "substation" },
              { key: "amount", label: "Total amount payable", type: "number" },
            ],
            verification: { periodField: "billing_period_end", entityField: "account_name", rules: [{ expression: "kwh > 0", message: "Units consumed must be greater than zero." }], maxChangePct: 40 },
          },
        },
        { key: "electricity_kwh", label: "Electricity consumed", type: "number", unit: "kWh", required: true, min: 0, field: "electricity_kwh" },
        { key: "renewable_kwh", label: "Of which renewable", type: "number", unit: "kWh", min: 0, field: "renewable_kwh" },
        { key: "contract_demand", label: "Contract demand / sanctioned load", type: "number", unit: "kVA", min: 0, field: "contract_demand_kva", help: "Usually printed on the bill — we'll pick it up." },
        { key: "substation", label: "Substation / feeder", type: "text" },
        { key: "diesel_litres", label: "Diesel used (generators, vehicles)", type: "number", unit: "litres", min: 0 },
      ],
    },
    {
      id: "people", title: "Workforce & safety",
      questions: [
        { key: "employees", label: "Average headcount in the period", type: "number", required: true, min: 0 },
        { key: "lost_time_injuries", label: "Lost-time injuries", type: "number", min: 0 },
        { key: "training_hours", label: "Total training hours delivered", type: "number", min: 0 },
        { key: "has_hs_policy", label: "Do you have a documented health & safety policy?", type: "radio", required: true, options: [{ value: "yes", label: "Yes", score: 100 }, { value: "in_progress", label: "In progress", score: 50 }, { value: "no", label: "No", score: 0 }] },
        {
          key: "site_video", label: "Optional: short walk-through video of the site", type: "file", accept: ["mp4", "mov", "webm"], showIf: "has_hs_policy == 'yes'",
          extraction: { documentType: "Factory / site walk-through video", fields: [
            { key: "ppe_visible", label: "Workers visibly wearing PPE", type: "boolean" },
            { key: "fire_exits_marked", label: "Fire exits visibly marked", type: "boolean" },
          ] },
        },
      ],
    },
    {
      id: "governance", title: "Certifications & governance",
      questions: [
        { key: "certifications", label: "Current certifications", type: "checkbox", options: [
          { value: "iso14001", label: "ISO 14001", score: 40 }, { value: "iso45001", label: "ISO 45001", score: 30 },
          { value: "iso9001", label: "ISO 9001", score: 20 }, { value: "sa8000", label: "SA8000", score: 10 } ] },
        {
          key: "certificates", label: "Upload certificates", type: "file", accept: ["pdf", "jpg", "png", "docx"], multiple: true, showIf: "count(certifications) > 0",
          extraction: { documentType: "Certification certificate", fields: [
            { key: "standard", label: "Standard certified (e.g. ISO 14001:2015)", type: "string" },
            { key: "holder_name", label: "Certificate holder", type: "string" },
            { key: "valid_until", label: "Expiry date", type: "date" },
          ], verification: { entityField: "holder_name" } },
        },
        { key: "code_of_conduct", label: "Supplier code of conduct signed", type: "boolean", required: true },
        { key: "next_audit", label: "Next external audit date", type: "date" },
      ],
    },
    {
      id: "performance", title: "Delivery & quality",
      questions: [
        { key: "on_time_pct", label: "On-time delivery", type: "number", unit: "%", min: 0, max: 100 },
        { key: "defect_ppm", label: "Defects (parts per million)", type: "number", min: 0 },
        { key: "comments", label: "Anything else we should know?", type: "textarea" },
      ],
    },
  ],
  metrics: [
    { key: "renewable_share", label: "Renewable share (%)", expression: "renewable_kwh / electricity_kwh * 100" },
    { key: "scope2_tco2e", label: "Scope 2 emissions (tCO2e, grid EF 0.716 kg/kWh)", expression: "electricity_kwh * 0.000716" },
    { key: "ltifr", label: "LTIFR (per million hours)", expression: "lost_time_injuries / (employees * 2000 * period.days / 365) * 1000000" },
    { key: "training_per_employee", label: "Training hours per employee", expression: "training_hours / employees" },
  ],
};

const P = (key: string, name: string, group: string, weight: number, expression: string, scoring: Scoring, unit?: string) => ({ key, name, group, weight, expression, scoring, unit });

export const STARTER_GROUPS = [
  { key: "esg", name: "ESG", parent: null, weight: 0.6 },
  { key: "environment", name: "Environment", parent: "esg", weight: 0.4 },
  { key: "social", name: "Social", parent: "esg", weight: 0.35 },
  { key: "governance", name: "Governance", parent: "esg", weight: 0.25 },
  { key: "performance", name: "Performance", parent: null, weight: 0.4 },
];

export const STARTER_PARAMS = [
  P("renewable_share", "Renewable energy share", "environment", 2, "renewable_share", { method: "linear", min: 0, max: 100, higherIsBetter: true }, "%"),
  P("energy_trend", "Energy use vs last period", "environment", 1, "pct_change(electricity_kwh, prev.electricity_kwh)", { method: "linear", min: -20, max: 20, higherIsBetter: false }, "%"),
  P("iso14001", "ISO 14001 certified", "environment", 1, "contains(certifications, 'iso14001') ? 100 : 0", { method: "formula", expression: "value" }),
  P("ltifr", "Lost-time injury frequency", "social", 2, "ltifr", { method: "bands", higherIsBetter: false, bands: [{ gte: 0.5, score: 100 }, { gte: 2, score: 75 }, { gte: 5, score: 40 }, { gte: 1e9, score: 0 }] }),
  P("training", "Training hours / employee", "social", 1, "training_per_employee", { method: "linear", min: 0, max: 40, higherIsBetter: true }, "h"),
  P("hs_policy", "Health & safety policy", "social", 1, "score(has_hs_policy)", { method: "formula", expression: "value" }),
  P("certifications", "Certification coverage", "governance", 2, "score(certifications)", { method: "linear", min: 0, max: 100, higherIsBetter: true }),
  P("code_of_conduct", "Code of conduct signed", "governance", 1, "code_of_conduct ? 100 : 0", { method: "formula", expression: "value" }),
  P("on_time", "On-time delivery", "performance", 2, "on_time_pct", { method: "linear", min: 80, max: 100, higherIsBetter: true }, "%"),
  P("quality", "Defect rate", "performance", 1, "defect_ppm", { method: "bands", higherIsBetter: false, bands: [{ gte: 100, score: 100 }, { gte: 500, score: 70 }, { gte: 2000, score: 40 }, { gte: 1e12, score: 0 }] }, "ppm"),
];

export async function seedStarterFramework(orgId: string) {
  await seedDictionary(orgId);
  const ids: Record<string, string> = {};
  for (const g of STARTER_GROUPS) {
    const r = await db.parameterGroup.create({ data: { orgId, key: g.key, name: g.name, weight: g.weight, parentId: g.parent ? ids[g.parent] : null } });
    ids[g.key] = r.id;
  }
  for (const p of STARTER_PARAMS) {
    await db.parameter.create({ data: { orgId, key: p.key, name: p.name, unit: p.unit, weight: p.weight, expression: p.expression, scoring: p.scoring as Prisma.InputJsonValue, groupId: ids[p.group] } });
  }
  const t = await db.template.create({ data: { orgId, name: "Monthly ESG & performance", description: "Energy, safety, certifications and delivery KPIs with AI bill extraction." } });
  await db.templateVersion.create({ data: { templateId: t.id, version: 1, definition: STARTER_TEMPLATE as unknown as Prisma.InputJsonValue, published: true } });
  return t;
}

/** Starter data dictionary: canonical fields with the many names they appear under. */
export const STARTER_FIELDS: { key: string; label: string; unit?: string; dataType?: string; description?: string; synonyms: string[] }[] = [
  { key: "electricity_kwh", label: "Electricity consumption", unit: "kWh", synonyms: ["units consumed", "energy consumed", "energy used", "kwh billed", "consumption", "energy charges units", "net units", "billed units"] },
  { key: "renewable_kwh", label: "Renewable electricity", unit: "kWh", synonyms: ["green energy units", "green power", "solar units", "renewable energy", "open access green units"] },
  { key: "contract_demand_kva", label: "Contract demand", unit: "kVA", synonyms: ["sanctioned load", "contracted demand", "connected load"] },
  { key: "max_demand_kva", label: "Maximum demand", unit: "kVA", synonyms: ["recorded maximum demand", "md", "peak demand"] },
  { key: "diesel_litres", label: "Diesel consumption", unit: "litres", synonyms: ["hsd", "diesel used", "dg fuel"] },
  { key: "water_m3", label: "Water consumption", unit: "m3", synonyms: ["water used", "water drawn", "kl consumed"] },
  { key: "employees", label: "Headcount", unit: undefined, synonyms: ["number of employees", "workforce", "fte", "staff strength"] },
  { key: "parts_contracted", label: "Parts contracted", synonyms: ["contracted quantity", "po quantity", "ordered quantity"] },
  { key: "parts_delivered", label: "Parts delivered", synonyms: ["delivered quantity", "received quantity", "grn quantity", "supplied quantity"] },
  { key: "parts_accepted", label: "Parts accepted", synonyms: ["accepted quantity", "passed inspection", "ok parts", "qc passed"] },
  { key: "parts_rejected", label: "Parts rejected", synonyms: ["rejected quantity", "ng parts", "defective parts", "qc failed"] },
  { key: "on_time_delivery_pct", label: "On-time delivery", unit: "%", synonyms: ["otd", "otif", "on time in full", "delivery performance"] },
  { key: "audit_score", label: "Supplier audit score", synonyms: ["audit rating", "assessment score"] },
  { key: "open_capa", label: "Open corrective actions", synonyms: ["open capas", "open ncrs", "open 8d"] },
  { key: "responsiveness_rating", label: "Responsiveness rating", synonyms: ["responsiveness", "communication rating"] },
];

export async function seedDictionary(orgId: string) {
  for (const f of STARTER_FIELDS) {
    await db.fieldDefinition.upsert({
      where: { orgId_key: { orgId, key: f.key } },
      create: { orgId, key: f.key, label: f.label, unit: f.unit ?? null, dataType: f.dataType ?? "number", description: f.description ?? null, synonyms: f.synonyms },
      update: {},
    });
  }
}
