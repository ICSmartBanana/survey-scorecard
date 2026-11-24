import { STARTER_TEMPLATE } from "./starter";
import type { TemplateDefinition } from "./types";
import { BRSR_CORE_VALUE_CHAIN, CBAM_SUPPLIER, SUPPLIER_CONDUCT, SUPPLIER_GHG, VSME_BASIC } from "./gallery-regulatory";

const likert = [
  { value: "1", label: "Very poor", score: 0 }, { value: "2", label: "Poor", score: 25 }, { value: "3", label: "OK", score: 50 },
  { value: "4", label: "Good", score: 75 }, { value: "5", label: "Excellent", score: 100 },
];

/** Supplier quality review: half from our own systems (connectors), half from the supplier. */
export const SUPPLIER_QUALITY: TemplateDefinition = {
  settings: { paged: true, showProgress: true, thankYou: "Thanks — your quality review has been sent to the supplier quality team." },
  sections: [
    {
      id: "system", title: "From our systems", description: "Filled automatically from our quality, vendor-management and procurement systems.",
      questions: [
        { key: "parts_contracted", label: "Parts contracted this period", type: "number", answeredBy: "org", field: "parts_contracted", sourceHint: "QMS: contracted quantity for the supplier and period" },
        { key: "parts_delivered", label: "Parts delivered", type: "number", answeredBy: "org", field: "parts_delivered", sourceHint: "QMS: delivered quantity" },
        { key: "parts_accepted", label: "Parts that passed incoming inspection", type: "number", answeredBy: "org", field: "parts_accepted", sourceHint: "QMS: accepted / passed quantity" },
        { key: "parts_rejected", label: "Parts rejected", type: "number", answeredBy: "org", field: "parts_rejected", sourceHint: "QMS: rejected quantity" },
        { key: "on_time_delivery", label: "On-time delivery", type: "number", unit: "%", answeredBy: "org", field: "on_time_delivery_pct", sourceHint: "QMS or ERP on-time delivery percentage" },
        { key: "ppap_status", label: "PPAP / part approval status", type: "select", answeredBy: "org", options: [{ value: "approved", label: "Approved", score: 100 }, { value: "interim", label: "Interim approval", score: 60 }, { value: "rejected", label: "Rejected", score: 0 }], sourceHint: "QMS part approval (PPAP) status" },
        { key: "audit_score", label: "Last supplier audit score", type: "number", unit: "/100", answeredBy: "org", field: "audit_score", sourceHint: "Vendor management system scorecard (MCP)" },
        { key: "open_capas", label: "Open corrective actions (CAPA)", type: "number", answeredBy: "org", field: "open_capa", sourceHint: "Vendor management system (MCP)" },
        { key: "risk_tier", label: "Supplier risk tier", type: "select", answeredBy: "org", options: [{ value: "low", label: "Low", score: 100 }, { value: "medium", label: "Medium", score: 50 }, { value: "high", label: "High", score: 0 }], sourceHint: "Vendor management system scorecard — no fixed mapping, the AI data agent finds it" },
        { key: "buyer_responsiveness", label: "Buyer's rating of responsiveness", type: "number", unit: "/5", answeredBy: "org", field: "responsiveness_rating", sourceHint: "Ask the procurement agent" },
      ],
    },
    {
      id: "supplier", title: "Your view (supplier)",
      description: "Your own figures for the period — type them in or fill them from your connected systems (e.g. your ERP). We cross-check them against ours.",
      questions: [
        { key: "supplier_on_time_delivery", label: "Your on-time delivery %", type: "number", unit: "%", field: "on_time_delivery_pct", min: 0, max: 100, help: "Share of order lines delivered on or before the confirmed date, per your records." },
        { key: "supplier_parts_delivered", label: "Parts you delivered", type: "number", field: "parts_delivered", min: 0, help: "Total parts shipped to us in the period, per your records." },
        { key: "root_causes", label: "Main root causes for rejected parts", type: "checkbox", allowOther: true, options: [{ value: "material", label: "Material" }, { value: "process", label: "Process / machine" }, { value: "handling", label: "Handling / packaging" }, { value: "spec", label: "Unclear specification" }] },
        { key: "corrective_plan", label: "Corrective action plan for {{root_causes}}", type: "textarea", showIf: "count(root_causes) > 0" },
        { key: "capacity_next_q", label: "Capacity you can commit next quarter", type: "slider", min: 0, max: 150, step: 5, unit: "%" },
        { key: "collaboration", label: "How is working with us?", type: "matrix", rows: [{ value: "forecasts", label: "Forecast accuracy" }, { value: "payments", label: "Payment on time" }, { value: "communication", label: "Communication" }], options: likert },
        { key: "recommend", label: "How likely are you to recommend us as a customer to other suppliers?", type: "nps" },
      ],
    },
  ],
  metrics: [
    { key: "acceptance_rate", label: "Acceptance rate (%)", expression: "parts_accepted / parts_delivered * 100" },
    { key: "delivery_fulfilment", label: "Delivery vs contract (%)", expression: "parts_delivered / parts_contracted * 100" },
    { key: "quality_ppm", label: "Defects (PPM)", expression: "parts_rejected / parts_delivered * 1000000" },
  ],
};

export const CUSTOMER_NPS: TemplateDefinition = {
  settings: { paged: true, showProgress: true, thankYou: "Thank you for your feedback!" },
  sections: [
    { id: "nps", title: "Overall", questions: [
      { key: "nps", label: "How likely are you to recommend us to a friend or colleague?", type: "nps", required: true },
      { key: "nps_reason", label: "What's the main reason for your score of {{nps}}?", type: "textarea" },
    ] },
    { id: "detail", title: "The details", questions: [
      { key: "aspects", label: "Rate us on…", type: "matrix", rows: [{ value: "quality", label: "Product quality" }, { value: "price", label: "Value for money" }, { value: "support", label: "Support" }, { value: "delivery", label: "Delivery speed" }], options: likert },
      { key: "priorities", label: "Rank what matters most to you", type: "ranking", options: [{ value: "price", label: "Price" }, { value: "quality", label: "Quality" }, { value: "speed", label: "Speed" }, { value: "service", label: "Service" }] },
      { key: "heard_from", label: "How did you hear about us?", type: "radio", allowOther: true, randomize: true, options: [{ value: "search", label: "Search engine" }, { value: "friend", label: "Friend / colleague" }, { value: "social", label: "Social media" }, { value: "event", label: "Event" }] },
      { key: "stars", label: "Overall satisfaction", type: "rating", max: 5 },
    ] },
  ],
  metrics: [],
};

export const SUPPLIER_ONBOARDING: TemplateDefinition = {
  settings: { showProgress: true },
  sections: [
    { id: "company", title: "Company details", questions: [
      { key: "legal_name", label: "Registered legal name", type: "text", required: true },
      { key: "tax_id", label: "Tax / GST / VAT number", type: "text", required: true },
      { key: "contact_email", label: "Primary contact email", type: "email", required: true },
      { key: "website", label: "Website", type: "url" },
      { key: "contract_period", label: "Proposed contract period", type: "daterange" },
    ] },
    { id: "compliance", title: "Compliance documents", questions: [
      { key: "insurance", label: "Liability insurance certificate", type: "file", accept: ["pdf", "jpg", "png"], required: true,
        extraction: { documentType: "Insurance certificate", fields: [
          { key: "insurer", label: "Insurance company", type: "string" },
          { key: "insured_name", label: "Insured party name", type: "string" },
          { key: "cover_amount", label: "Cover amount", type: "number" },
          { key: "valid_until", label: "Policy expiry date", type: "date", required: true },
        ], verification: { entityField: "insured_name", rules: [{ expression: "cover_amount >= 1000000", message: "Cover is below the 1,000,000 minimum." }] } } },
      { key: "policies", label: "Policies you have in place", type: "checkbox", options: [{ value: "coc", label: "Code of conduct" }, { value: "anti_bribery", label: "Anti-bribery" }, { value: "hs", label: "Health & safety" }, { value: "privacy", label: "Data privacy" }] },
      { key: "sanctions", label: "Is your company or any owner subject to sanctions?", type: "boolean", required: true },
    ] },
  ],
  metrics: [],
};

export const GALLERY: { key: string; name: string; description: string; definition?: TemplateDefinition }[] = [
  { key: "blank", name: "Blank", description: "Start from scratch." },
  { key: "esg", name: "Monthly ESG & performance", description: "Energy (AI bill extraction), safety, certifications, delivery KPIs.", definition: STARTER_TEMPLATE },
  { key: "supplier_quality", name: "Supplier quality review", description: "Quality data pulled from your systems (QMS, VMS, agents) + the supplier's view.", definition: SUPPLIER_QUALITY },
  { key: "customer_nps", name: "Customer satisfaction (NPS)", description: "NPS, Likert grid, ranking, piping — share via public link / QR.", definition: CUSTOMER_NPS },
  { key: "supplier_onboarding", name: "Supplier onboarding & compliance", description: "Company details + insurance certificate with AI expiry checks.", definition: SUPPLIER_ONBOARDING },
  // Regulatory supplier data requests — sources and adaptation notes in docs/templates.md
  { key: "vsme_basic", name: "VSME basic module (EU SME sustainability)", description: "EU VSME B1–B11 datapoints — the most a CSRD company may ask value-chain SMEs under the Omnibus I cap. Energy bills pre-fill B3.", definition: VSME_BASIC },
  { key: "brsr_core_value_chain", name: "BRSR Core — value chain partner data", description: "India SEBI BRSR Core attributes for value-chain partners: GHG, energy, water, waste, safety, gender wages, MSME sourcing, intensities.", definition: BRSR_CORE_VALUE_CHAIN },
  { key: "cbam_supplier", name: "CBAM supplier data pack (EU importer → non-EU producer)", description: "Definitive-period CBAM data: installation, CN codes, production route, direct/indirect embedded emissions, precursors, carbon price paid, verification report extraction.", definition: CBAM_SUPPLIER },
  { key: "supplier_ghg", name: "Supplier energy & GHG (Scope 3 cat. 1 supplier-specific)", description: "Electricity and fuel use → Scope 1/2 calculated with the built-in emission-factor library, allocated to your purchases.", definition: SUPPLIER_GHG },
  { key: "supplier_conduct", name: "Supplier code of conduct & human-rights due diligence", description: "Policies, risk assessment, forced/child labour controls, grievance mechanism, social audits with report extraction.", definition: SUPPLIER_CONDUCT },
];
