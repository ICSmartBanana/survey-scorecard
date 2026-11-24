/**
 * Regulatory supplier data-request templates (research notes and sources: docs/templates.md).
 *
 *  - VSME_BASIC          EU VSME basic module (B1–B11) — what CSRD reporters may ask SMEs under the Omnibus I value-chain cap
 *  - BRSR_CORE_VALUE_CHAIN  India SEBI BRSR Core attributes for value-chain partners
 *  - CBAM_SUPPLIER       EU CBAM definitive-period data pack from a non-EU installation operator
 *  - SUPPLIER_GHG        Supplier-specific Scope 3 cat. 1 data with emissions calculated from the factor library (ef())
 *  - SUPPLIER_CONDUCT    Supplier code of conduct & human-rights due diligence
 */
import type { Option, Question, TemplateDefinition } from "./types";

const yesNo = (yes = 100, no = 0): Option[] => [{ value: "yes", label: "Yes", score: yes }, { value: "no", label: "No", score: no }];

/** Countries covered by the grid factors in src/lib/emission-factors.ts (ISO alpha-2 values, so ef("grid_" + x) works). */
const COUNTRIES: Option[] = [
  ["IN", "India"], ["CN", "China"], ["US", "United States"], ["GB", "United Kingdom"], ["DE", "Germany"], ["FR", "France"],
  ["VN", "Viet Nam"], ["TH", "Thailand"], ["ID", "Indonesia"], ["BD", "Bangladesh"], ["TR", "Türkiye"], ["MX", "Mexico"],
  ["BR", "Brazil"], ["JP", "Japan"], ["KR", "Korea, Republic of"], ["other", "Other"],
].map(([value, label]) => ({ value, label }));

/** Electricity bill with AI extraction; prefills the given questions (unit is converted to the question's unit). */
function electricityBill(key: string, prefillTotal: string, prefillRenewable: string | null, unit: "kWh" | "MWh"): Question {
  return {
    key, label: "Electricity bills / meter statements for the period", type: "file", accept: ["pdf", "jpg", "jpeg", "png", "xlsx", "csv"], multiple: true,
    help: "Upload all bills for the period — we'll add up the consumption for you.",
    extraction: {
      documentType: "Electricity bill",
      instructions: "If there are several meters or bills, sum the units consumed. Green / renewable units only if the bill states them.",
      fields: [
        { key: "account_name", label: "Account holder / consumer name", type: "string" },
        { key: "billing_period_end", label: "Billing period end date (or bill date)", type: "date" },
        { key: "consumption", label: "Electricity consumed", type: "number", unit, required: true, prefill: prefillTotal, synonyms: ["units consumed", "net units", "billed units"] },
        ...(prefillRenewable ? [{ key: "renewable", label: "Renewable / green electricity (0 if not stated)", type: "number" as const, unit, prefill: prefillRenewable }] : []),
        { key: "supplier", label: "Electricity supplier / utility", type: "string" },
      ],
      verification: { periodField: "billing_period_end", entityField: "account_name", rules: [{ expression: "consumption > 0", message: "Consumption must be greater than zero." }], maxChangePct: 40 },
    },
  };
}

// ---------------------------------------------------------------------------------------------
// 1. VSME basic module
// ---------------------------------------------------------------------------------------------
const POLICY_COLS: Option[] = [
  { value: "public", label: "Policy — publicly available", score: 100 },
  { value: "internal", label: "Policy — internal only", score: 75 },
  { value: "practice", label: "Practices, no formal policy", score: 40 },
  { value: "none", label: "Nothing in place", score: 0 },
];

export const VSME_BASIC: TemplateDefinition = {
  settings: { paged: true, showProgress: true, thankYou: "Thank you — your VSME basic-module data has been shared with your customer." },
  sections: [
    {
      id: "b1", title: "B1 · Basis for preparation",
      description: "Under the EU Omnibus I value-chain cap, CSRD companies may not ask value-chain SMEs (up to 1,000 employees) for more than the voluntary (VSME) standard. This request stays within the VSME basic module (B1–B11). Answer for the same scope as your financial statements.",
      questions: [
        { key: "reporting_period", label: "Reporting period", type: "daterange", required: true },
        { key: "vsme_option", label: "Which VSME option does this data follow?", type: "radio", required: true, options: [{ value: "basic", label: "Basic module only" }, { value: "basic_comprehensive", label: "Basic + comprehensive module" }] },
        { key: "report_scope", label: "Scope of the data", type: "radio", required: true, options: [{ value: "individual", label: "Individual company" }, { value: "consolidated", label: "Consolidated (group incl. subsidiaries)" }] },
        { key: "subsidiaries", label: "Subsidiaries included (name and registered address)", type: "textarea", showIf: "report_scope == 'consolidated'" },
        { key: "legal_form", label: "Legal form", type: "select", allowOther: true, options: [{ value: "llc", label: "Private limited company" }, { value: "plc", label: "Public limited company" }, { value: "partnership", label: "Partnership" }, { value: "sole", label: "Sole proprietorship" }, { value: "coop", label: "Cooperative" }] },
        { key: "nace_codes", label: "NACE sector classification code(s)", type: "text", placeholder: "e.g. C25.62", help: "The 4-digit NACE Rev. 2 code(s) of your main activities." },
        { key: "turnover_eur", label: "Turnover", type: "number", unit: "EUR", min: 0, required: true, field: "revenue" },
        { key: "balance_sheet_eur", label: "Balance sheet total", type: "number", unit: "EUR", min: 0 },
        { key: "headcount_basis", label: "Employee numbers are reported in", type: "radio", options: [{ value: "headcount", label: "Headcount" }, { value: "fte", label: "Full-time equivalents (FTE)" }] },
        { key: "employees_total", label: "Number of employees", type: "number", min: 0, required: true, field: "employees" },
        { key: "primary_country", label: "Country of primary operations", type: "select", options: COUNTRIES, allowOther: true },
        { key: "sites", label: "Sites: address and geolocation of significant sites", type: "textarea", placeholder: "Site name — address — lat, long", help: "Owned or leased sites, e.g. factories, warehouses, offices." },
        { key: "sustainability_labels", label: "Sustainability certifications or labels (issuer, date, rating)", type: "textarea" },
        { key: "omitted_info", label: "Information omitted because it is classified or sensitive (if any)", type: "textarea" },
      ],
    },
    {
      id: "b2", title: "B2 · Practices, policies and future initiatives",
      questions: [
        { key: "policies", label: "Do you have practices, policies or future initiatives for…", type: "matrix", options: POLICY_COLS, rows: [
          { value: "climate", label: "Climate change" }, { value: "pollution", label: "Pollution" }, { value: "water", label: "Water and marine resources" },
          { value: "biodiversity", label: "Biodiversity and ecosystems" }, { value: "circular", label: "Circular economy" }, { value: "own_workforce", label: "Own workforce" },
          { value: "value_chain_workers", label: "Workers in the value chain" }, { value: "communities", label: "Affected communities" },
          { value: "consumers", label: "Consumers and end-users" }, { value: "business_conduct", label: "Business conduct" },
        ] },
        { key: "has_targets", label: "Have you set targets for any of these topics?", type: "boolean" },
        { key: "targets_detail", label: "Describe the targets (topic, baseline, target year)", type: "textarea", showIf: "has_targets" },
      ],
    },
    {
      id: "b3", title: "B3 · Energy and greenhouse gas emissions",
      description: "Upload your electricity bills first — we'll pre-fill electricity consumption.",
      questions: [
        electricityBill("energy_bills", "electricity_mwh", "electricity_renewable_mwh", "MWh"),
        { key: "electricity_mwh", label: "Electricity consumed", type: "number", unit: "MWh", min: 0, required: true, field: "electricity_kwh" },
        { key: "electricity_renewable_mwh", label: "Of which renewable electricity", type: "number", unit: "MWh", min: 0, field: "renewable_kwh", help: "Only if backed by contracts / certificates, or own generation." },
        { key: "fuel_energy_mwh", label: "Energy from fuels (gas, diesel, petrol, LPG, coal…)", type: "number", unit: "MWh", min: 0, field: "fuel_energy_kwh" },
        { key: "fuel_renewable_mwh", label: "Of which from renewable fuels (biomass, biogas, HVO…)", type: "number", unit: "MWh", min: 0 },
        { key: "scope1_tco2e", label: "Gross Scope 1 GHG emissions", type: "number", unit: "tCO2e", min: 0, required: true, field: "scope1_tco2e" },
        { key: "scope2_location_tco2e", label: "Gross location-based Scope 2 GHG emissions", type: "number", unit: "tCO2e", min: 0, required: true, field: "scope2_location_tco2e" },
        { key: "scope2_market_tco2e", label: "Market-based Scope 2 (optional)", type: "number", unit: "tCO2e", min: 0, field: "scope2_market_tco2e" },
        { key: "ghg_method", label: "How were emissions calculated?", type: "radio", options: [{ value: "own", label: "Own GHG Protocol calculation" }, { value: "tool", label: "Calculation tool / consultant" }, { value: "estimate", label: "Estimate" }], allowOther: true },
      ],
    },
    {
      id: "b4_b7", title: "B4–B7 · Pollution, biodiversity, water, resources and waste",
      questions: [
        { key: "pollutant_reporting", label: "B4: Are you legally required to report pollutant emissions to air, water or soil (e.g. under an environmental permit or E-PRTR)?", type: "boolean" },
        { key: "pollutants", label: "Pollutants emitted: pollutant, medium (air/water/soil), amount and unit", type: "textarea", showIf: "pollutant_reporting" },
        { key: "pollutant_report", label: "Pollutant report or permit filing", type: "file", accept: ["pdf", "xlsx", "csv"], showIf: "pollutant_reporting" },
        { key: "biodiversity_sites", label: "B5: Number of sites in or near biodiversity-sensitive areas", type: "number", min: 0, field: "biodiversity_sensitive_sites", help: "E.g. Natura 2000 sites, UNESCO World Heritage, Key Biodiversity Areas." },
        { key: "biodiversity_area_ha", label: "Area of those sites", type: "number", unit: "ha", min: 0, showIf: "biodiversity_sites > 0" },
        { key: "sealed_area_ha", label: "Land use: total sealed area (optional)", type: "number", unit: "ha", min: 0 },
        { key: "water_withdrawal_m3", label: "B6: Total water withdrawal", type: "number", unit: "m3", min: 0, field: "water_withdrawal_m3" },
        { key: "water_stress_withdrawal_m3", label: "Of which at sites in areas of high water stress", type: "number", unit: "m3", min: 0 },
        { key: "water_consumption_m3", label: "Water consumption (withdrawal minus discharge), if your processes consume significant water", type: "number", unit: "m3", min: 0, field: "water_m3" },
        { key: "circular_principles", label: "B7: Do you apply circular-economy principles (e.g. design for reuse, recycled inputs, repair)?", type: "boolean" },
        { key: "circular_detail", label: "Describe them briefly", type: "textarea", showIf: "circular_principles" },
        { key: "waste_non_hazardous_t", label: "Non-hazardous waste generated", type: "number", unit: "t", min: 0, field: "waste_non_hazardous_t" },
        { key: "waste_hazardous_t", label: "Hazardous waste generated", type: "number", unit: "t", min: 0, field: "waste_hazardous_t" },
        { key: "waste_recycled_t", label: "Waste diverted to recycling or reuse", type: "number", unit: "t", min: 0, field: "waste_recycled_t" },
        { key: "material_flows", label: "If material-intensive: annual mass of key materials used (material, tonnes)", type: "textarea" },
      ],
    },
    {
      id: "b8_b10", title: "B8–B10 · Workforce",
      questions: [
        { key: "employees_permanent", label: "B8: Employees on permanent contracts", type: "number", min: 0, field: "employees_permanent" },
        { key: "employees_temporary", label: "Employees on temporary contracts", type: "number", min: 0, field: "employees_temporary" },
        { key: "employees_female", label: "Female employees", type: "number", min: 0, field: "employees_female" },
        { key: "employees_male", label: "Male employees", type: "number", min: 0 },
        { key: "employees_by_country", label: "Employees by country (if you employ people in more than one country)", type: "textarea", placeholder: "DE: 40, PL: 25" },
        { key: "turnover_rate_pct", label: "Employee turnover rate (if 50+ employees)", type: "number", unit: "%", min: 0, max: 100, field: "employee_turnover_pct" },
        { key: "recordable_accidents", label: "B9: Number of recordable work-related accidents", type: "number", min: 0, required: true, field: "recordable_accidents" },
        { key: "hours_worked", label: "Total hours worked by employees", type: "number", unit: "h", min: 0, field: "hours_worked", help: "Used to calculate the accident rate per million hours." },
        { key: "fatalities", label: "Fatalities from work-related injuries and ill health", type: "number", min: 0, required: true, field: "fatalities" },
        { key: "min_wage_compliant", label: "B10: Do all employees receive pay equal to or above the applicable minimum wage?", type: "radio", options: yesNo() },
        { key: "gender_pay_gap_pct", label: "Gender pay gap (difference in average pay, men vs women, as % of men's pay)", type: "number", unit: "%", field: "gender_pay_gap_pct", help: "Basic module asks for this; VSME exempts companies below 150 employees from B8–B10 breakdowns." },
        { key: "collective_bargaining_pct", label: "Employees covered by collective bargaining agreements", type: "number", unit: "%", min: 0, max: 100, field: "collective_bargaining_pct" },
        { key: "training_hours_female", label: "Average training hours per female employee", type: "number", unit: "h", min: 0 },
        { key: "training_hours_male", label: "Average training hours per male employee", type: "number", unit: "h", min: 0 },
      ],
    },
    {
      id: "b11", title: "B11 · Convictions and fines for corruption and bribery",
      questions: [
        { key: "corruption_convictions", label: "Number of convictions for violation of anti-corruption and anti-bribery laws in the period", type: "number", min: 0, required: true, field: "corruption_convictions" },
        { key: "corruption_fines_eur", label: "Total amount of fines for those violations", type: "number", unit: "EUR", min: 0, field: "corruption_fines_eur" },
        { key: "vsme_report", label: "Optional: your full VSME report", type: "file", accept: ["pdf", "docx", "xlsx", "xhtml"],
          extraction: { documentType: "VSME sustainability report", instructions: "The report follows the EFRAG VSME standard (basic module B1–B11).", fields: [
            { key: "company_name", label: "Reporting company", type: "string" },
            { key: "period_end", label: "Reporting period end", type: "date" },
            { key: "total_employees", label: "Number of employees", type: "number", prefill: "employees_total" },
            { key: "electricity", label: "Electricity consumption", type: "number", unit: "MWh", prefill: "electricity_mwh" },
            { key: "scope1", label: "Gross Scope 1 emissions (tCO2e)", type: "number", prefill: "scope1_tco2e" },
            { key: "scope2_location", label: "Gross location-based Scope 2 emissions (tCO2e)", type: "number", prefill: "scope2_location_tco2e" },
            { key: "accidents", label: "Number of recordable work-related accidents", type: "number", prefill: "recordable_accidents" },
          ], verification: { periodField: "period_end", entityField: "company_name" } } },
      ],
    },
  ],
  metrics: [
    { key: "total_energy_mwh", label: "Total energy consumption (MWh)", expression: "coalesce(electricity_mwh, 0) + coalesce(fuel_energy_mwh, 0)" },
    { key: "renewable_energy_share", label: "Renewable share of energy (%)", expression: "(coalesce(electricity_renewable_mwh, 0) + coalesce(fuel_renewable_mwh, 0)) / total_energy_mwh * 100" },
    { key: "ghg_scope12_tco2e", label: "Scope 1 + 2 location-based (tCO2e)", expression: "scope1_tco2e + scope2_location_tco2e" },
    { key: "ghg_intensity_per_meur", label: "GHG intensity (tCO2e per EUR million turnover)", expression: "ghg_scope12_tco2e / (turnover_eur / 1000000)" },
    { key: "accident_rate", label: "Recordable accident rate (per 1,000,000 hours)", expression: "recordable_accidents / hours_worked * 1000000" },
    { key: "female_share", label: "Female employees (%)", expression: "employees_female / employees_total * 100" },
    { key: "waste_total_t", label: "Total waste (t)", expression: "coalesce(waste_non_hazardous_t, 0) + coalesce(waste_hazardous_t, 0)" },
    { key: "waste_diversion_pct", label: "Waste diverted to recycling / reuse (%)", expression: "waste_recycled_t / waste_total_t * 100" },
  ],
};

// ---------------------------------------------------------------------------------------------
// 2. BRSR Core — value-chain partner data (India)
// ---------------------------------------------------------------------------------------------
export const BRSR_CORE_VALUE_CHAIN: TemplateDefinition = {
  settings: { paged: true, showProgress: true, thankYou: "Thank you — your BRSR Core value-chain data has been received." },
  sections: [
    {
      id: "partner", title: "About you",
      description: "SEBI's BRSR Core asks large listed companies to disclose ESG data for value-chain partners that individually make up 2% or more of their purchases or sales. Please report for the financial year (April–March) for the entity that supplies us.",
      questions: [
        { key: "financial_year", label: "Financial year", type: "select", required: true, options: [{ value: "fy2025_26", label: "FY 2025-26" }, { value: "fy2026_27", label: "FY 2026-27" }, { value: "fy2024_25", label: "FY 2024-25" }] },
        { key: "partner_role", label: "Your role in our value chain", type: "radio", required: true, options: [{ value: "upstream", label: "Upstream (supplier)" }, { value: "downstream", label: "Downstream (customer / distributor)" }] },
        { key: "cin_gstin", label: "CIN / GSTIN", type: "text" },
        { key: "is_msme", label: "Are you registered as an MSME (Udyam)?", type: "boolean" },
        { key: "revenue_inr_cr", label: "Revenue from operations", type: "number", unit: "INR crore", min: 0, required: true, field: "revenue", help: "Used for intensity ratios. The listed entity adjusts for purchasing power parity (PPP) when consolidating." },
        { key: "boundary", label: "Reporting boundary", type: "radio", options: [{ value: "standalone", label: "Standalone entity" }, { value: "consolidated", label: "Consolidated group" }, { value: "plant", label: "Only the plant(s) supplying us" }] },
      ],
    },
    {
      id: "ghg_energy", title: "Attributes 1 & 3 · GHG and energy footprint",
      questions: [
        electricityBill("electricity_bills", "electricity_kwh", "renewable_kwh", "kWh"),
        { key: "electricity_kwh", label: "Electricity purchased from the grid", type: "number", unit: "kWh", min: 0, required: true, field: "electricity_kwh" },
        { key: "renewable_kwh", label: "Of which renewable (open access green power, RECs, captive RE)", type: "number", unit: "kWh", min: 0, field: "renewable_kwh" },
        { key: "energy_total_gj", label: "Total energy consumed (all sources)", type: "number", unit: "GJ", min: 0, required: true, field: "total_energy_gj" },
        { key: "energy_renewable_gj", label: "Of which from renewable sources", type: "number", unit: "GJ", min: 0, field: "renewable_energy_gj" },
        { key: "scope1_tco2e", label: "Total Scope 1 emissions", type: "number", unit: "tCO2e", min: 0, required: true, field: "scope1_tco2e", help: "CO2, CH4, N2O, HFCs, PFCs, SF6, NF3 — GHG Protocol." },
        { key: "scope2_tco2e", label: "Total Scope 2 emissions", type: "number", unit: "tCO2e", min: 0, field: "scope2_location_tco2e", help: "Leave blank and we will estimate it from your electricity and the CEA grid factor." },
      ],
    },
    {
      id: "water", title: "Attribute 2 · Water footprint",
      questions: [
        { key: "water_withdrawal_kl", label: "Total water withdrawal", type: "number", unit: "kl", min: 0, required: true, field: "water_withdrawal_m3" },
        { key: "water_sources", label: "Sources of withdrawal", type: "checkbox", options: [{ value: "surface", label: "Surface water" }, { value: "ground", label: "Groundwater" }, { value: "third_party", label: "Third-party water" }, { value: "seawater", label: "Seawater / desalinated" }, { value: "other", label: "Other" }] },
        { key: "water_consumption_kl", label: "Total water consumption", type: "number", unit: "kl", min: 0, required: true, field: "water_m3" },
        { key: "water_discharge_kl", label: "Total water discharged", type: "number", unit: "kl", min: 0, field: "water_discharge_m3" },
        { key: "water_discharge_treated", label: "Is discharged water treated before discharge?", type: "radio", options: [{ value: "all", label: "All of it", score: 100 }, { value: "part", label: "Part of it", score: 50 }, { value: "none", label: "None", score: 0 }, { value: "na", label: "No discharge (ZLD)", score: 100 }] },
      ],
    },
    {
      id: "waste", title: "Attribute 4 · Embracing circularity (waste)",
      questions: [
        { key: "waste_by_category", label: "Waste generated (tonnes) — plastic, e-waste, bio-medical, construction & demolition, battery, radioactive, other hazardous, other non-hazardous", type: "textarea", placeholder: "Plastic: 12.5\nE-waste: 0.8\nOther non-hazardous: 140" },
        { key: "waste_total_t", label: "Total waste generated", type: "number", unit: "t", min: 0, required: true, field: "waste_total_t" },
        { key: "waste_hazardous_t", label: "Of which hazardous", type: "number", unit: "t", min: 0, field: "waste_hazardous_t" },
        { key: "waste_recovered_t", label: "Waste recovered (recycled, re-used, other recovery)", type: "number", unit: "t", min: 0, field: "waste_recycled_t" },
        { key: "waste_disposed_t", label: "Waste disposed (incineration, landfill, other)", type: "number", unit: "t", min: 0 },
      ],
    },
    {
      id: "people", title: "Attributes 5 & 6 · Employee wellbeing, safety and gender diversity",
      questions: [
        { key: "wellbeing_spend_inr", label: "Spending on employee and worker wellbeing (health & accident insurance, maternity / paternity benefits, day care…)", type: "number", unit: "INR", min: 0, field: "wellbeing_spend" },
        { key: "employees_total", label: "Employees and workers (permanent + other)", type: "number", min: 0, required: true, field: "employees" },
        { key: "hours_worked", label: "Person-hours worked", type: "number", unit: "h", min: 0, field: "hours_worked" },
        { key: "lost_time_injuries", label: "Lost-time injuries", type: "number", min: 0, required: true, field: "lost_time_injuries" },
        { key: "recordable_injuries", label: "Total recordable work-related injuries", type: "number", min: 0, field: "recordable_accidents" },
        { key: "high_consequence_injuries", label: "High-consequence work-related injuries or ill health (excluding fatalities)", type: "number", min: 0 },
        { key: "fatalities", label: "Fatalities", type: "number", min: 0, required: true, field: "fatalities" },
        { key: "gross_wages_total_inr", label: "Total gross wages paid", type: "number", unit: "INR", min: 0, field: "gross_wages_total" },
        { key: "gross_wages_female_inr", label: "Gross wages paid to females", type: "number", unit: "INR", min: 0, field: "gross_wages_female" },
        { key: "posh_complaints", label: "Complaints under the POSH Act (Sexual Harassment of Women at Workplace)", type: "number", min: 0 },
      ],
    },
    {
      id: "inclusive", title: "Attribute 7 · Inclusive development, green credits and assurance",
      questions: [
        { key: "msme_sourcing_pct", label: "Input material sourced from MSMEs / small producers (by value)", type: "number", unit: "%", min: 0, max: 100, field: "msme_sourcing_pct" },
        { key: "india_sourcing_pct", label: "Input material sourced from within India (by value)", type: "number", unit: "%", min: 0, max: 100 },
        { key: "smaller_towns_wages_pct", label: "Wages paid to people employed in rural / semi-urban locations (% of total wage cost)", type: "number", unit: "%", min: 0, max: 100 },
        { key: "green_credits", label: "Green credits generated or procured in the year (Green Credit Programme)", type: "number", min: 0 },
        { key: "assurance_status", label: "Has this data been assessed or assured by a third party?", type: "radio", options: [{ value: "reasonable", label: "Reasonable assurance", score: 100 }, { value: "limited", label: "Limited assurance", score: 75 }, { value: "internal", label: "Internal review only", score: 30 }, { value: "none", label: "No", score: 0 }] },
        { key: "assurance_statement", label: "Assurance / assessment statement", type: "file", accept: ["pdf"], showIf: "assurance_status == 'reasonable' || assurance_status == 'limited'",
          extraction: { documentType: "Assurance statement on ESG / BRSR data", fields: [
            { key: "assured_entity", label: "Entity whose data is assured", type: "string" },
            { key: "assurance_provider", label: "Assurance provider", type: "string" },
            { key: "standard", label: "Assurance standard (e.g. ISAE 3000, ISSA 5000, SSAE 3000)", type: "string" },
            { key: "level", label: "Level of assurance (limited / reasonable)", type: "string" },
            { key: "period_end", label: "End of period covered", type: "date" },
            { key: "scope1", label: "Assured Scope 1 emissions (tCO2e)", type: "number", prefill: "scope1_tco2e" },
          ], verification: { periodField: "period_end", entityField: "assured_entity" } } },
      ],
    },
  ],
  metrics: [
    // Scope 2: reported value, or estimate from grid electricity x grid factor for the vendor's country (default India / CEA)
    { key: "scope2_used_tco2e", label: "Scope 2 used (tCO2e)", expression: "coalesce(scope2_tco2e, (electricity_kwh - coalesce(renewable_kwh, 0)) * ef('grid_' + coalesce(vendor.country, 'IN')) / 1000)" },
    { key: "ghg_intensity", label: "GHG intensity (tCO2e per INR crore revenue)", expression: "(scope1_tco2e + scope2_used_tco2e) / revenue_inr_cr" },
    { key: "energy_intensity", label: "Energy intensity (GJ per INR crore revenue)", expression: "energy_total_gj / revenue_inr_cr" },
    { key: "renewable_energy_pct", label: "Renewable energy (%)", expression: "energy_renewable_gj / energy_total_gj * 100" },
    { key: "water_intensity", label: "Water intensity (kl per INR crore revenue)", expression: "water_consumption_kl / revenue_inr_cr" },
    { key: "waste_intensity", label: "Waste intensity (t per INR crore revenue)", expression: "waste_total_t / revenue_inr_cr" },
    { key: "waste_recovery_pct", label: "Waste recovered (%)", expression: "waste_recovered_t / waste_total_t * 100" },
    { key: "ltifr", label: "LTIFR (per million person-hours)", expression: "lost_time_injuries / hours_worked * 1000000" },
    { key: "wellbeing_spend_pct", label: "Wellbeing spend (% of revenue)", expression: "wellbeing_spend_inr / (revenue_inr_cr * 10000000) * 100" },
    { key: "female_wages_pct", label: "Gross wages paid to females (% of total)", expression: "gross_wages_female_inr / gross_wages_total_inr * 100" },
  ],
};

// ---------------------------------------------------------------------------------------------
// 3. CBAM supplier data pack (definitive period, from 1 January 2026)
// ---------------------------------------------------------------------------------------------
export const CBAM_SUPPLIER: TemplateDefinition = {
  settings: { paged: true, showProgress: true, thankYou: "Thank you — your installation's CBAM emissions data has been sent to the EU importer (authorised CBAM declarant)." },
  sections: [
    {
      id: "installation", title: "Installation and operator",
      description: "Since 1 January 2026 the EU importer (an authorised CBAM declarant, if importing more than 50 tonnes of CBAM goods a year) must declare the emissions embedded in these goods and surrender CBAM certificates. Without verified actual data from your installation, default values apply — which usually cost more. Please answer for the installation where the goods were produced.",
      questions: [
        { key: "operator_name", label: "Operator name", type: "text", required: true },
        { key: "operator_registry_id", label: "Operator / installation identifier in the CBAM Registry (if registered)", type: "text" },
        { key: "installation_name", label: "Installation name", type: "text", required: true },
        { key: "installation_address", label: "Installation address", type: "textarea", required: true },
        { key: "installation_country", label: "Country of the installation", type: "select", required: true, options: COUNTRIES },
        { key: "installation_unlocode", label: "UN/LOCODE of the installation's location", type: "text", placeholder: "e.g. INMAA" },
        { key: "installation_coordinates", label: "Coordinates of the main emission source (lat, long)", type: "text" },
        { key: "contact_email", label: "Contact for CBAM questions", type: "email", required: true },
      ],
    },
    {
      id: "goods", title: "Goods supplied",
      questions: [
        { key: "reporting_period", label: "Reporting period of the emissions data", type: "daterange", required: true, help: "Normally a calendar year; may be a fiscal year of at least 3 months where justified." },
        { key: "cn_code", label: "CN code of the goods (8 digits)", type: "text", required: true, placeholder: "e.g. 7208 51 20" },
        { key: "goods_sector", label: "CBAM sector", type: "radio", required: true, options: [
          { value: "iron_steel", label: "Iron and steel" }, { value: "aluminium", label: "Aluminium" }, { value: "cement", label: "Cement" },
          { value: "fertilisers", label: "Fertilisers" }, { value: "hydrogen", label: "Hydrogen" } ] },
        { key: "goods_category", label: "Aggregated goods category", type: "select", required: true, allowOther: true, options: [
          { value: "sintered_ore", label: "Sintered ore" }, { value: "pig_iron", label: "Pig iron" }, { value: "ferro_alloys", label: "FeMn, FeCr, FeNi" }, { value: "dri", label: "Direct reduced iron" },
          { value: "crude_steel", label: "Crude steel" }, { value: "iron_steel_products", label: "Iron or steel products" },
          { value: "unwrought_al", label: "Unwrought aluminium" }, { value: "al_products", label: "Aluminium products" },
          { value: "clinker", label: "Cement clinker" }, { value: "cement", label: "Cement" }, { value: "aluminous_cement", label: "Aluminous cement" }, { value: "calcined_clay", label: "Calcined clay" },
          { value: "ammonia", label: "Ammonia" }, { value: "nitric_acid", label: "Nitric acid" }, { value: "urea", label: "Urea" }, { value: "mixed_fertilisers", label: "Mixed fertilisers" },
          { value: "hydrogen", label: "Hydrogen" } ] },
        { key: "production_route", label: "Production route", type: "select", required: true, allowOther: true, options: [
          { value: "bf_bof", label: "Blast furnace – basic oxygen furnace (BF-BOF)" }, { value: "dri_eaf", label: "Direct reduction – electric arc furnace (DRI-EAF)" },
          { value: "scrap_eaf", label: "Scrap-based electric arc furnace" }, { value: "primary_electrolysis", label: "Primary aluminium (electrolysis)" },
          { value: "secondary_al", label: "Secondary aluminium (remelting scrap)" }, { value: "clinker_kiln", label: "Clinker kiln" },
          { value: "haber_bosch", label: "Haber-Bosch (steam reforming / gasification)" }, { value: "electrolysis_h2", label: "Electrolysis of water" } ] },
        { key: "production_t", label: "Total production of these goods at the installation in the period", type: "number", unit: "t", min: 0, required: true, field: "cbam_production_t" },
        { key: "quantity_supplied_t", label: "Quantity supplied to us in the period", type: "number", unit: "t", min: 0, required: true, field: "cbam_quantity_supplied_t" },
        { key: "qualifying_parameters", label: "Sector-specific qualifying parameters (e.g. clinker ratio, scrap share, alloy content, nitrogen content)", type: "textarea" },
      ],
    },
    {
      id: "emissions", title: "Embedded emissions",
      questions: [
        { key: "determination_method", label: "How were the embedded emissions determined?", type: "radio", required: true, options: [
          { value: "actual", label: "Actual emissions, monitored under the CBAM monitoring rules", score: 100 },
          { value: "default", label: "Default values published by the Commission", score: 30 } ] },
        { key: "see_direct", label: "Specific direct embedded emissions (SEE direct)", type: "number", unit: "tCO2e/t", min: 0, required: true, field: "cbam_see_direct", help: "Direct emissions per tonne of goods, including those of relevant precursors." },
        { key: "electricity_mwh_per_t", label: "Electricity consumed per tonne of goods", type: "number", unit: "MWh/t", min: 0, field: "cbam_electricity_mwh_per_t" },
        { key: "electricity_source", label: "Source of that electricity", type: "radio", options: [
          { value: "grid", label: "Grid" }, { value: "direct_connection", label: "Direct technical connection to a generator" }, { value: "ppa", label: "Power purchase agreement" }, { value: "own", label: "Own generation" } ] },
        { key: "electricity_ef", label: "Emission factor of that electricity", type: "number", unit: "tCO2/MWh", min: 0, help: "Leave blank for grid electricity and we'll use the national grid factor from our factor library." },
        { key: "electricity_ef_source", label: "Source of the electricity emission factor", type: "text", showIf: "electricity_ef > 0" },
        { key: "see_indirect", label: "Specific indirect embedded emissions (SEE indirect)", type: "number", unit: "tCO2e/t", min: 0, field: "cbam_see_indirect", help: "Emissions from the electricity consumed per tonne. Counted for CBAM certificates for cement and fertilisers." },
        { key: "uses_precursors", label: "Are relevant precursors used (e.g. clinker, pig iron, crude steel, ammonia, unwrought aluminium)?", type: "boolean" },
        { key: "precursors", label: "Precursors: CN code, quantity per tonne of goods, SEE direct / indirect, producing installation and country", type: "textarea", showIf: "uses_precursors" },
        { key: "communication_template", label: "Commission CBAM communication template (operator → declarant), if you have filled one", type: "file", accept: ["xlsx", "xls", "pdf"],
          extraction: { documentType: "CBAM communication template for installation operators", instructions: "Read the summary sheet for the goods supplied.", fields: [
            { key: "installation", label: "Installation name", type: "string" },
            { key: "cn_code", label: "CN code", type: "string" },
            { key: "see_direct", label: "Specific direct embedded emissions (tCO2e/t)", type: "number", prefill: "see_direct" },
            { key: "see_indirect", label: "Specific indirect embedded emissions (tCO2e/t)", type: "number", prefill: "see_indirect" },
            { key: "period_end", label: "Reporting period end", type: "date" },
          ], verification: { periodField: "period_end", entityField: "installation", rules: [{ expression: "see_direct >= 0", message: "Direct embedded emissions cannot be negative." }] } } },
      ],
    },
    {
      id: "carbon_price", title: "Carbon price paid in the country of origin",
      questions: [
        { key: "carbon_price_paid", label: "Was a carbon price effectively paid for these emissions in the country of origin (carbon tax or emissions trading)?", type: "boolean", required: true },
        { key: "carbon_price_instrument", label: "Type of carbon pricing instrument", type: "radio", showIf: "carbon_price_paid", options: [{ value: "ets", label: "Emissions trading system" }, { value: "tax", label: "Carbon tax / levy" }], allowOther: true },
        { key: "carbon_price_per_t", label: "Carbon price paid per tonne of goods (after rebates / free allocation)", type: "number", unit: "EUR/t", min: 0, showIf: "carbon_price_paid", field: "cbam_carbon_price_paid" },
        { key: "carbon_price_rebates", label: "Rebates, free allocation or other compensation received (describe)", type: "textarea", showIf: "carbon_price_paid" },
        { key: "carbon_price_evidence", label: "Evidence of carbon price paid (certified by an independent person)", type: "file", accept: ["pdf"], showIf: "carbon_price_paid" },
      ],
    },
    {
      id: "verification", title: "Verification",
      questions: [
        { key: "verification_report", label: "Verification report from an accredited CBAM verifier", type: "file", accept: ["pdf"], help: "Actual emissions must be verified; without it the importer has to use default values.",
          extraction: { documentType: "CBAM emissions verification report", instructions: "Look for the verification opinion and the specific embedded emissions per goods category.", fields: [
            { key: "verifier_name", label: "Verifier (accredited verification body)", type: "string", required: true },
            { key: "accreditation_body", label: "National accreditation body", type: "string" },
            { key: "installation_name", label: "Installation verified", type: "string", required: true },
            { key: "operator_name", label: "Operator", type: "string" },
            { key: "period_start", label: "Reporting period start", type: "date" },
            { key: "period_end", label: "Reporting period end", type: "date", required: true },
            { key: "see_direct", label: "Verified specific direct embedded emissions (tCO2e/t)", type: "number", prefill: "see_direct" },
            { key: "see_indirect", label: "Verified specific indirect embedded emissions (tCO2e/t)", type: "number", prefill: "see_indirect" },
            { key: "opinion", label: "Verification opinion (e.g. 'verified as satisfactory', 'not satisfactory')", type: "string" },
            { key: "site_visit", label: "Site visit carried out", type: "boolean" },
          ], verification: { periodField: "period_end", entityField: "operator_name", rules: [{ expression: "see_direct >= 0", message: "Verified direct emissions cannot be negative." }] } } },
        { key: "verifier_name", label: "Verifier name", type: "text" },
      ],
    },
  ],
  metrics: [
    { key: "grid_ef_used", label: "Electricity EF used (tCO2/MWh)", expression: "coalesce(electricity_ef, ef('grid_' + coalesce(installation_country, vendor.country)))" },
    { key: "see_indirect_used", label: "SEE indirect used (tCO2e/t)", expression: "coalesce(see_indirect, electricity_mwh_per_t * grid_ef_used)" },
    { key: "see_total", label: "Specific embedded emissions, direct + indirect (tCO2e/t)", expression: "see_direct + coalesce(see_indirect_used, 0)" },
    { key: "see_cbam_relevant", label: "Embedded emissions counted for certificates (tCO2e/t)", expression: "goods_sector == 'cement' || goods_sector == 'fertilisers' ? see_total : see_direct" },
    { key: "embedded_supplied_tco2e", label: "Embedded emissions in goods supplied to us (tCO2e)", expression: "see_cbam_relevant * quantity_supplied_t" },
    { key: "carbon_price_paid_total", label: "Carbon price paid on goods supplied (EUR)", expression: "carbon_price_paid ? carbon_price_per_t * quantity_supplied_t : 0" },
  ],
};

// ---------------------------------------------------------------------------------------------
// 4. Supplier energy & GHG — Scope 3 category 1, supplier-specific method
// ---------------------------------------------------------------------------------------------
const FUELS: [key: string, label: string, unit: string, field: string][] = [
  ["diesel_litres", "Diesel (generators, vehicles, boilers)", "litres", "diesel_litres"],
  ["petrol_litres", "Petrol / gasoline", "litres", "petrol_litres"],
  ["lpg_litres", "LPG", "litres", "lpg_litres"],
  ["natural_gas_kwh", "Natural gas", "kWh", "natural_gas_kwh"],
  ["coal_tonnes", "Coal", "t", "coal_tonnes"],
  ["fuel_oil_litres", "Fuel oil / furnace oil", "litres", "fuel_oil_litres"],
];

export const SUPPLIER_GHG: TemplateDefinition = {
  settings: { paged: true, showProgress: true, thankYou: "Thank you — we'll calculate your emissions and share the results with you." },
  sections: [
    {
      id: "site", title: "Site and allocation",
      description: "We use your energy data to calculate supplier-specific emissions for the goods you sell us (GHG Protocol Scope 3, category 1). Report for the site(s) that make our products.",
      questions: [
        { key: "site_country", label: "Country of the producing site", type: "select", required: true, options: COUNTRIES, help: "Selects the grid electricity emission factor." },
        { key: "site_name", label: "Site name and address", type: "textarea" },
        { key: "total_revenue", label: "Total revenue of the site / company in the period", type: "number", min: 0, required: true, field: "revenue", help: "Any currency — use the same currency below." },
        { key: "revenue_from_us", label: "Revenue from sales to us in the period", type: "number", min: 0, required: true, field: "revenue_from_customer" },
        { key: "allocation_basis", label: "Is revenue a fair basis to allocate your emissions to our products?", type: "radio", options: [{ value: "yes", label: "Yes" }, { value: "mass", label: "No — mass/units would be better" }, { value: "unsure", label: "Not sure" }] },
        { key: "share_by_mass_pct", label: "Share of your production (by mass or units) delivered to us", type: "number", unit: "%", min: 0, max: 100, showIf: "allocation_basis == 'mass'" },
      ],
    },
    {
      id: "energy", title: "Energy use",
      description: "Upload electricity bills first — we'll pre-fill the numbers.",
      questions: [
        electricityBill("electricity_bills", "electricity_kwh", "renewable_kwh", "kWh"),
        { key: "electricity_kwh", label: "Electricity consumed", type: "number", unit: "kWh", min: 0, required: true, field: "electricity_kwh" },
        { key: "renewable_kwh", label: "Of which renewable, backed by certificates / PPA / own generation", type: "number", unit: "kWh", min: 0, field: "renewable_kwh" },
        { key: "supplier_grid_ef", label: "Optional: supplier-specific electricity emission factor", type: "number", unit: "kg CO2e/kWh", min: 0, help: "Only if your utility publishes one. Otherwise we use the national grid factor." },
        ...FUELS.map(([key, label, unit, field]): Question => ({ key, label, type: "number", unit, min: 0, field })),
        { key: "fuel_receipts", label: "Fuel purchase invoices (optional)", type: "file", accept: ["pdf", "jpg", "png", "xlsx"], multiple: true,
          extraction: { documentType: "Fuel invoice or delivery note", instructions: "Sum quantities across invoices per fuel type.", fields: [
            { key: "supplier_name", label: "Fuel supplier", type: "string" },
            { key: "invoice_date", label: "Invoice / delivery date", type: "date" },
            { key: "diesel", label: "Diesel quantity", type: "number", unit: "litres", prefill: "diesel_litres", synonyms: ["HSD", "gas oil"] },
            { key: "petrol", label: "Petrol quantity", type: "number", unit: "litres", prefill: "petrol_litres" },
            { key: "lpg", label: "LPG quantity", type: "number", unit: "litres", prefill: "lpg_litres" },
          ], verification: { periodField: "invoice_date" } } },
      ],
    },
    {
      id: "reported", title: "Your own GHG inventory (if you have one)",
      questions: [
        { key: "has_inventory", label: "Do you calculate your own Scope 1 and 2 emissions?", type: "boolean" },
        { key: "reported_scope1_tco2e", label: "Your reported Scope 1", type: "number", unit: "tCO2e", min: 0, showIf: "has_inventory", field: "scope1_tco2e" },
        { key: "reported_scope2_market_tco2e", label: "Your reported Scope 2 (market-based)", type: "number", unit: "tCO2e", min: 0, showIf: "has_inventory", field: "scope2_market_tco2e" },
        { key: "inventory_statement", label: "GHG inventory or verification statement", type: "file", accept: ["pdf"], showIf: "has_inventory",
          extraction: { documentType: "GHG inventory report or verification statement", fields: [
            { key: "organisation", label: "Organisation", type: "string" },
            { key: "period_end", label: "End of reporting period", type: "date" },
            { key: "scope1", label: "Scope 1 emissions (tCO2e)", type: "number", prefill: "reported_scope1_tco2e" },
            { key: "scope2_market", label: "Scope 2 market-based emissions (tCO2e)", type: "number", prefill: "reported_scope2_market_tco2e" },
            { key: "verifier", label: "Verification body (if verified)", type: "string" },
          ], verification: { periodField: "period_end", entityField: "organisation" } } },
        { key: "has_sbti", label: "Do you have a science-based or net-zero target?", type: "radio", options: [{ value: "validated", label: "Yes, validated by SBTi", score: 100 }, { value: "committed", label: "Committed / in progress", score: 60 }, { value: "own", label: "Own target, not validated", score: 40 }, { value: "no", label: "No", score: 0 }] },
      ],
    },
  ],
  metrics: [
    { key: "grid_ef", label: "Grid factor used (kg CO2e/kWh)", expression: "coalesce(supplier_grid_ef, ef('grid_' + coalesce(site_country, vendor.country)))" },
    { key: "scope1_calc_tco2e", label: "Scope 1 from fuels (tCO2e)", expression: "(coalesce(diesel_litres, 0) * ef('diesel_l') + coalesce(petrol_litres, 0) * ef('petrol_l') + coalesce(lpg_litres, 0) * ef('lpg_l') + coalesce(natural_gas_kwh, 0) * ef('natural_gas_kwh') + coalesce(coal_tonnes, 0) * ef('coal_t') + coalesce(fuel_oil_litres, 0) * ef('fuel_oil_l')) / 1000" },
    { key: "scope2_location_calc_tco2e", label: "Scope 2 location-based (tCO2e)", expression: "electricity_kwh * grid_ef / 1000" },
    { key: "scope2_market_calc_tco2e", label: "Scope 2 market-based, simplified (tCO2e)", expression: "max(electricity_kwh - coalesce(renewable_kwh, 0), 0) * grid_ef / 1000" },
    { key: "supplier_total_tco2e", label: "Supplier Scope 1 + 2 (tCO2e)", expression: "scope1_calc_tco2e + scope2_market_calc_tco2e" },
    { key: "allocation_share", label: "Share allocated to us", expression: "allocation_basis == 'mass' && share_by_mass_pct > 0 ? share_by_mass_pct / 100 : revenue_from_us / total_revenue" },
    { key: "scope3_cat1_tco2e", label: "Our Scope 3 cat. 1 from this supplier (tCO2e)", expression: "supplier_total_tco2e * allocation_share" },
    { key: "emission_intensity", label: "Supplier intensity (tCO2e per million revenue)", expression: "supplier_total_tco2e / (total_revenue / 1000000)" },
    { key: "renewable_share", label: "Renewable electricity (%)", expression: "coalesce(renewable_kwh, 0) / electricity_kwh * 100" },
  ],
};

// ---------------------------------------------------------------------------------------------
// 5. Supplier code of conduct & human-rights due diligence
// ---------------------------------------------------------------------------------------------
export const SUPPLIER_CONDUCT: TemplateDefinition = {
  settings: { paged: true, showProgress: true, thankYou: "Thank you — your due-diligence answers have been sent to our responsible sourcing team." },
  sections: [
    {
      id: "policies", title: "Code of conduct and policies",
      description: "Based on the UN Guiding Principles, OECD Due Diligence Guidance and ILO core conventions — the basis of EU CSDDD, the EU Forced Labour Regulation and national laws such as Germany's LkSG.",
      questions: [
        { key: "coc_signed", label: "Have you signed our supplier code of conduct?", type: "radio", required: true, options: [{ value: "yes", label: "Yes", score: 100 }, { value: "own_equivalent", label: "We follow our own equivalent code", score: 75 }, { value: "no", label: "No", score: 0 }] },
        { key: "coc_document", label: "Signed code of conduct or your equivalent code", type: "file", accept: ["pdf", "docx"], showIf: "coc_signed == 'yes' || coc_signed == 'own_equivalent'" },
        { key: "hr_policy", label: "Human-rights policy", type: "radio", required: true, options: [{ value: "public_board", label: "Public, approved by senior management / board", score: 100 }, { value: "internal", label: "Internal only", score: 60 }, { value: "none", label: "None", score: 0 }] },
        { key: "policy_topics", label: "Your policies explicitly cover", type: "checkbox", options: [
          { value: "forced_labour", label: "Forced, bonded and prison labour", score: 15 }, { value: "child_labour", label: "Child labour and young workers", score: 15 },
          { value: "association", label: "Freedom of association and collective bargaining", score: 10 }, { value: "discrimination", label: "Non-discrimination and harassment", score: 10 },
          { value: "wages", label: "Living / minimum wages and working hours", score: 10 }, { value: "hs", label: "Health and safety", score: 10 },
          { value: "environment", label: "Environment", score: 10 }, { value: "bribery", label: "Anti-bribery and corruption", score: 10 },
          { value: "whistleblower", label: "Whistleblower protection / non-retaliation", score: 10 } ] },
        { key: "policy_upload", label: "Human-rights / social policy document", type: "file", accept: ["pdf", "docx"], showIf: "hr_policy != 'none'",
          extraction: { documentType: "Human rights or social compliance policy", fields: [
            { key: "company_name", label: "Company the policy applies to", type: "string" },
            { key: "approval_date", label: "Date approved or last reviewed", type: "date" },
            { key: "approved_by", label: "Approved by (role)", type: "string" },
            { key: "covers_forced_labour", label: "Prohibits forced or bonded labour", type: "boolean" },
            { key: "covers_child_labour", label: "Prohibits child labour", type: "boolean" },
            { key: "covers_grievance", label: "Describes a grievance mechanism", type: "boolean" },
          ], verification: { entityField: "company_name" } } },
      ],
    },
    {
      id: "due_diligence", title: "Risk assessment and your own supply chain",
      questions: [
        { key: "risk_assessment", label: "Do you assess human-rights and environmental risks in your operations and supply chain?", type: "radio", required: true, options: [{ value: "annual", label: "Yes, at least annually", score: 100 }, { value: "adhoc", label: "Ad hoc", score: 50 }, { value: "no", label: "No", score: 0 }] },
        { key: "salient_risks", label: "Most salient risks you identified", type: "checkbox", allowOther: true, showIf: "risk_assessment != 'no'", options: [
          { value: "forced_labour", label: "Forced labour" }, { value: "child_labour", label: "Child labour" }, { value: "excessive_hours", label: "Excessive working hours" },
          { value: "wages", label: "Wages below living wage" }, { value: "hs", label: "Health and safety" }, { value: "migrant", label: "Migrant worker exploitation / recruitment fees" },
          { value: "land", label: "Land rights" }, { value: "pollution", label: "Pollution / water" } ] },
        { key: "suppliers_screened_pct", label: "Share of your direct suppliers (by spend) screened for these risks", type: "number", unit: "%", min: 0, max: 100, field: "suppliers_screened_pct" },
        { key: "cascade_coc", label: "Do you require your own suppliers to follow an equivalent code of conduct?", type: "radio", options: yesNo() },
        { key: "high_risk_inputs", label: "Do any of the goods you supply us contain inputs from high-risk sources?", type: "checkbox", options: [
          { value: "cotton", label: "Cotton" }, { value: "polysilicon", label: "Polysilicon" }, { value: "cobalt", label: "Cobalt" }, { value: "mica", label: "Mica" },
          { value: "3tg", label: "Tin, tantalum, tungsten, gold (3TG)" }, { value: "palm_oil", label: "Palm oil" }, { value: "seafood", label: "Wild-caught seafood" }, { value: "none", label: "None of these" } ] },
        { key: "traceability_docs", label: "Traceability documentation for those inputs (origin, smelter / mill lists, certificates)", type: "file", accept: ["pdf", "xlsx", "csv"], multiple: true, showIf: "count(high_risk_inputs) > 0 && !contains(high_risk_inputs, 'none')" },
      ],
    },
    {
      id: "labour", title: "Forced and child labour controls",
      questions: [
        { key: "age_verification", label: "Do you verify the age of every worker at hiring with an official document?", type: "radio", required: true, options: yesNo() },
        { key: "recruitment_fees", label: "Do any workers pay recruitment fees or related costs to get their job?", type: "radio", required: true, options: [{ value: "never", label: "No — employer pays policy, checked", score: 100 }, { value: "unknown", label: "We don't know", score: 20 }, { value: "sometimes", label: "Yes, some workers", score: 0 }] },
        { key: "id_retention", label: "Are workers' passports or identity documents ever retained by the company or agents?", type: "radio", required: true, options: yesNo(0, 100) },
        { key: "freedom_to_leave", label: "Can workers resign with reasonable notice and leave premises / dormitories freely?", type: "radio", required: true, options: yesNo() },
        { key: "uses_agency_workers", label: "Do you use labour agencies, migrant workers or home workers?", type: "boolean" },
        { key: "agency_controls", label: "How are agencies vetted and monitored?", type: "textarea", showIf: "uses_agency_workers" },
        { key: "young_workers", label: "Number of workers under 18", type: "number", min: 0 },
      ],
    },
    {
      id: "grievance", title: "Grievance mechanism",
      questions: [
        { key: "grievance_mechanism", label: "Do you have a grievance / whistleblowing channel?", type: "radio", required: true, options: [{ value: "external", label: "Yes, run by an independent third party", score: 100 }, { value: "internal", label: "Yes, run internally", score: 70 }, { value: "no", label: "No", score: 0 }] },
        { key: "grievance_access", label: "Who can use it?", type: "checkbox", showIf: "grievance_mechanism != 'no'", options: [
          { value: "employees", label: "Own employees" }, { value: "contract_workers", label: "Contract / agency workers" }, { value: "supplier_workers", label: "Workers at our suppliers" }, { value: "communities", label: "Local communities" } ] },
        { key: "grievance_anonymous", label: "Can complaints be made anonymously, in local languages?", type: "boolean", showIf: "grievance_mechanism != 'no'" },
        { key: "grievances_received", label: "Grievances received in the last 12 months", type: "number", min: 0, field: "grievances_received" },
        { key: "grievances_resolved", label: "Of which resolved", type: "number", min: 0, field: "grievances_resolved" },
        { key: "grievance_url", label: "Link to the channel (if public)", type: "url" },
      ],
    },
    {
      id: "audits", title: "Social audits",
      questions: [
        { key: "audit_standard", label: "Most recent independent social audit (last 24 months)", type: "radio", required: true, allowOther: true, options: [
          { value: "smeta", label: "SMETA (Sedex)", score: 100 }, { value: "sa8000", label: "SA8000 certification", score: 100 }, { value: "amfori", label: "amfori BSCI", score: 100 },
          { value: "rba", label: "RBA VAP", score: 100 }, { value: "customer", label: "Customer audit", score: 70 }, { value: "none", label: "None", score: 0 } ] },
        { key: "audit_report", label: "Audit report and corrective action plan", type: "file", accept: ["pdf", "xlsx"], showIf: "audit_standard != 'none'",
          extraction: { documentType: "Social compliance audit report", fields: [
            { key: "audit_standard", label: "Audit standard / scheme", type: "string" },
            { key: "audit_firm", label: "Audit firm", type: "string" },
            { key: "site_name", label: "Site audited", type: "string" },
            { key: "audit_date", label: "Audit date", type: "date", required: true },
            { key: "non_conformities", label: "Number of non-conformities", type: "number" },
            { key: "critical_findings", label: "Number of critical / zero-tolerance findings", type: "number", prefill: "critical_findings" },
            { key: "open_actions", label: "Open corrective actions", type: "number", prefill: "open_corrective_actions" },
          ], verification: { entityField: "site_name", rules: [{ expression: "critical_findings == 0 || critical_findings == null", message: "The audit reports critical / zero-tolerance findings." }] } } },
        { key: "critical_findings", label: "Critical / zero-tolerance findings in that audit", type: "number", min: 0, showIf: "audit_standard != 'none'" },
        { key: "open_corrective_actions", label: "Corrective actions still open", type: "number", min: 0, field: "open_capa", showIf: "audit_standard != 'none'" },
      ],
    },
  ],
  metrics: [
    { key: "policy_coverage", label: "Policy topic coverage (0–100)", expression: "score(policy_topics)" },
    { key: "grievance_resolution_pct", label: "Grievances resolved (%)", expression: "grievances_received > 0 ? grievances_resolved / grievances_received * 100 : 100" },
    { key: "forced_labour_controls", label: "Forced / child labour controls (0–100)", expression: "avg(score(age_verification), score(recruitment_fees), score(id_retention), score(freedom_to_leave))" },
  ],
};
