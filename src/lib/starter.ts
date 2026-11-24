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
  // Regulatory templates (VSME, BRSR Core, CBAM, Scope 3, due diligence) — see docs/templates.md
  { key: "revenue", label: "Revenue / turnover", unit: undefined, synonyms: ["turnover", "net turnover", "revenue from operations", "total revenue", "sales", "net sales"] },
  { key: "revenue_from_customer", label: "Revenue from sales to us", synonyms: ["sales to customer", "revenue from customer", "invoiced to customer"] },
  { key: "fuel_energy_kwh", label: "Energy from fuels", unit: "kWh", synonyms: ["fuel energy", "energy from fossil fuels", "fuel consumption energy"] },
  { key: "total_energy_gj", label: "Total energy consumption", unit: "GJ", synonyms: ["total energy consumed", "energy consumption", "total energy"] },
  { key: "renewable_energy_gj", label: "Renewable energy consumption", unit: "GJ", synonyms: ["energy from renewable sources", "renewable energy consumed"] },
  { key: "petrol_litres", label: "Petrol consumption", unit: "litres", synonyms: ["gasoline", "motor spirit", "ms", "petrol used"] },
  { key: "lpg_litres", label: "LPG consumption", unit: "litres", synonyms: ["liquefied petroleum gas", "lpg used", "autogas"] },
  { key: "natural_gas_kwh", label: "Natural gas consumption", unit: "kWh", synonyms: ["gas consumed", "png", "piped natural gas", "gas units"] },
  { key: "coal_tonnes", label: "Coal consumption", unit: "t", synonyms: ["coal used", "coal consumed", "steam coal"] },
  { key: "fuel_oil_litres", label: "Fuel oil consumption", unit: "litres", synonyms: ["furnace oil", "fo", "heavy fuel oil", "hfo", "residual fuel oil"] },
  { key: "scope1_tco2e", label: "Scope 1 GHG emissions", unit: "t", synonyms: ["direct emissions", "scope 1", "gross scope 1 ghg emissions", "direct ghg emissions"] },
  { key: "scope2_location_tco2e", label: "Scope 2 emissions (location-based)", unit: "t", synonyms: ["scope 2", "indirect emissions from purchased electricity", "location-based scope 2"] },
  { key: "scope2_market_tco2e", label: "Scope 2 emissions (market-based)", unit: "t", synonyms: ["market-based scope 2", "scope 2 market based"] },
  { key: "water_withdrawal_m3", label: "Water withdrawal", unit: "m3", synonyms: ["total water withdrawal", "water withdrawn", "water abstracted", "water intake"] },
  { key: "water_discharge_m3", label: "Water discharge", unit: "m3", synonyms: ["water discharged", "effluent discharged", "wastewater discharge"] },
  { key: "waste_total_t", label: "Total waste generated", unit: "t", synonyms: ["waste generated", "total waste"] },
  { key: "waste_hazardous_t", label: "Hazardous waste", unit: "t", synonyms: ["hazardous waste generated", "haz waste"] },
  { key: "waste_non_hazardous_t", label: "Non-hazardous waste", unit: "t", synonyms: ["non-hazardous waste generated", "general waste"] },
  { key: "waste_recycled_t", label: "Waste recycled or reused", unit: "t", synonyms: ["waste diverted", "waste recovered", "recycled waste", "waste diverted from disposal"] },
  { key: "biodiversity_sensitive_sites", label: "Sites in or near biodiversity-sensitive areas", synonyms: ["sites near protected areas", "sites in natura 2000"] },
  { key: "employees_permanent", label: "Permanent employees", synonyms: ["permanent staff", "employees on permanent contracts"] },
  { key: "employees_temporary", label: "Temporary employees", synonyms: ["temporary staff", "fixed-term employees", "contract employees"] },
  { key: "employees_female", label: "Female employees", synonyms: ["women employees", "number of women", "female headcount"] },
  { key: "employee_turnover_pct", label: "Employee turnover rate", unit: "%", synonyms: ["attrition rate", "staff turnover"] },
  { key: "hours_worked", label: "Hours worked", unit: "h", synonyms: ["person-hours worked", "man-hours", "total hours worked"] },
  { key: "lost_time_injuries", label: "Lost-time injuries", synonyms: ["lti", "lost time injuries", "lost-time incidents"] },
  { key: "recordable_accidents", label: "Recordable work-related accidents", synonyms: ["recordable injuries", "trir incidents", "work-related accidents", "recordable incidents"] },
  { key: "fatalities", label: "Work-related fatalities", synonyms: ["fatal accidents", "deaths", "fatal injuries"] },
  { key: "gender_pay_gap_pct", label: "Gender pay gap", unit: "%", synonyms: ["pay gap", "gender wage gap"] },
  { key: "collective_bargaining_pct", label: "Collective bargaining coverage", unit: "%", synonyms: ["employees covered by collective agreements", "union coverage"] },
  { key: "corruption_convictions", label: "Corruption and bribery convictions", synonyms: ["convictions for corruption", "bribery convictions"] },
  { key: "corruption_fines_eur", label: "Fines for corruption and bribery", unit: undefined, synonyms: ["anti-corruption fines", "bribery fines"] },
  { key: "wellbeing_spend", label: "Spending on employee wellbeing", synonyms: ["wellbeing expenditure", "employee welfare spend"] },
  { key: "gross_wages_total", label: "Total gross wages", synonyms: ["gross wages paid", "total wages", "salary and wages"] },
  { key: "gross_wages_female", label: "Gross wages paid to females", synonyms: ["wages paid to women", "female wages"] },
  { key: "msme_sourcing_pct", label: "Inputs sourced from MSMEs / small producers", unit: "%", synonyms: ["msme sourcing", "procurement from msmes", "small producers sourcing"] },
  { key: "cbam_production_t", label: "CBAM goods produced at installation", unit: "t", synonyms: ["activity level", "production quantity", "total production"] },
  { key: "cbam_quantity_supplied_t", label: "CBAM goods supplied to importer", unit: "t", synonyms: ["quantity imported", "net mass", "quantity supplied"] },
  { key: "cbam_see_direct", label: "Specific direct embedded emissions", unit: "tCO2e/t", synonyms: ["see direct", "specific direct emissions", "direct embedded emissions per tonne"] },
  { key: "cbam_see_indirect", label: "Specific indirect embedded emissions", unit: "tCO2e/t", synonyms: ["see indirect", "specific indirect emissions", "indirect embedded emissions per tonne"] },
  { key: "cbam_electricity_mwh_per_t", label: "Electricity consumed per tonne of goods", unit: "MWh/t", synonyms: ["specific electricity consumption", "electricity intensity"] },
  { key: "cbam_carbon_price_paid", label: "Carbon price paid in country of origin", unit: "EUR/t", synonyms: ["carbon price due", "carbon tax paid", "ets cost"] },
  { key: "suppliers_screened_pct", label: "Suppliers screened for human-rights risks", unit: "%", synonyms: ["supplier risk screening coverage", "suppliers assessed"] },
  { key: "grievances_received", label: "Grievances received", synonyms: ["complaints received", "whistleblower reports"] },
  { key: "grievances_resolved", label: "Grievances resolved", synonyms: ["complaints resolved", "grievances closed"] },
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
