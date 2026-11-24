import { describe, it, expect } from "vitest";
import { verify, nameSimilarity, parseDate } from "@/lib/agents/verify";
import { extractHeuristic, buildOutputSchema } from "@/lib/agents/extractor";
import { routeAgent } from "@/lib/agents/readers";
import type { ExtractionSchema } from "@/lib/types";

const schema: ExtractionSchema = {
  documentType: "Electricity bill",
  fields: [
    { key: "account_name", label: "Account holder name", type: "string" },
    { key: "kwh", label: "Units consumed kWh", type: "number", required: true, prefill: "electricity_kwh" },
    { key: "bill_date", label: "Bill date", type: "date" },
    { key: "amount", label: "Total amount", type: "number" },
  ],
  verification: { periodField: "bill_date", entityField: "account_name", rules: [{ expression: "kwh > 0", message: "kWh must be positive" }], maxChangePct: 50 },
};

const BILL = `NORTHGRID POWER DISTRIBUTION LTD
Account holder name: Acme Fabrication Pvt Ltd
Bill date: 2026-10-05
Substation: Peenya 66kV
Units consumed (kWh): 12,450
Total amount: 98,212.50`;

describe("agents", () => {
  it("routes files to specialist agents", () => {
    expect(routeAgent("bill.pdf", "application/pdf")).toBe("pdf");
    expect(routeAgent("meter.JPG", "")).toBe("image");
    expect(routeAgent("policy.docx", "")).toBe("docx");
    expect(routeAgent("data.xlsx", "")).toBe("spreadsheet");
    expect(routeAgent("site-walk.mp4", "")).toBe("video");
    expect(routeAgent("x.exe", "application/octet-stream")).toBeNull();
  });

  it("builds a strict JSON schema from the template's extraction schema", () => {
    const s = buildOutputSchema(schema) as { properties: { fields: { required: string[] } } };
    expect(s.properties.fields.required).toEqual(["account_name", "kwh", "bill_date", "amount"]);
  });

  it("heuristic extractor pulls labelled values", () => {
    const r = extractHeuristic({ agent: "pdf", text: BILL, visuals: [], notes: [] }, schema);
    expect(r.fields.kwh.value).toBe(12450);
    expect(r.fields.amount.value).toBe(98212.5);
    expect(r.fields.bill_date.value).toBe("2026-10-05");
    expect(r.fields.account_name.value).toBe("Acme Fabrication Pvt Ltd");
  });

  it("verification flags period, entity, anomalies, duplicates and rules", () => {
    const r = extractHeuristic({ agent: "pdf", text: BILL, visuals: [], notes: [] }, schema);
    r.issues = [];
    r.fields.kwh.confidence = r.fields.bill_date.confidence = r.fields.account_name.confidence = r.fields.amount.confidence = 0.95;
    const ok = verify({ result: r, schema, vendorName: "ACME Fabrication Private Limited", period: { start: parseDate("2026-09-01")!, end: parseDate("2026-09-30")! }, duplicateOf: [], previous: { electricity_kwh: 11000 } });
    expect(ok.needsReview).toBe(false);

    const bad = verify({ result: r, schema, vendorName: "Zenith Plastics", period: { start: parseDate("2026-01-01")!, end: parseDate("2026-01-31")! }, duplicateOf: [{ submissionId: "x", periodKey: "2026-08", vendorName: "Zenith" }], previous: { electricity_kwh: 2000 } });
    const codes = bad.checks.filter((c) => c.level !== "pass").map((c) => c.code);
    expect(codes).toEqual(expect.arrayContaining(["period", "entity", "anomaly", "duplicate"]));
    expect(bad.needsReview).toBe(true);
  });

  it("name similarity ignores legal suffixes", () => {
    expect(nameSimilarity("Acme Fabrication Pvt. Ltd.", "ACME FABRICATION PRIVATE LIMITED")).toBe(1);
    expect(parseDate("05/10/2026")!.toISOString().slice(0, 10)).toBe("2026-10-05");
  });
});

import { importQuestionnaire } from "@/lib/agents/template-import";
import { validateTemplate } from "@/lib/validate-template";
describe("questionnaire import (heuristic mode)", () => {
  it("turns a plain questionnaire into a valid template", async () => {
    const txt = `SECTION 1
ENVIRONMENT
1. Total electricity consumption in kWh?
2. Do you have an environmental policy? (Yes/No)
3. Please upload your ISO 14001 certificate:
SOCIAL
4. Number of employees?
5. Describe your grievance mechanism:
6. Date of last safety audit?`;
    const { definition, mode } = await importQuestionnaire(Buffer.from(txt), "q.txt", "text/plain");
    expect(mode).toBe("heuristic");
    const qs = definition.sections.flatMap((s) => s.questions);
    expect(qs.map((q) => q.type)).toEqual(["number", "radio", "file", "number", "textarea", "date"]);
    expect(definition.sections.map((s) => s.title)).toEqual(["ENVIRONMENT", "SOCIAL"]);
    expect(validateTemplate(definition)).toEqual([]);
  });
});

describe("semantic matching, units and discovered data", () => {
  const dict = [
    { key: "electricity_kwh", label: "Electricity consumption", unit: "kWh", synonyms: ["units consumed", "energy used", "kwh billed"] },
    { key: "contract_demand_kva", label: "Contract demand", unit: "kVA", synonyms: ["sanctioned load"] },
  ];
  const schema: ExtractionSchema = { fields: [{ key: "kwh", label: "Electricity consumption", type: "number", unit: "kWh", synonyms: ["energy used"] }] };
  const doc = { agent: "pdf" as const, visuals: [], notes: [], text: "POWERCO\nEnergy used: 12.45 MWh\nSanctioned load: 250 kVA\nMeter no: 99812" };
  it("matches a differently-named label, converts MWh to kWh, and surfaces other facts", () => {
    const r = extractHeuristic(doc, schema, dict);
    expect(r.fields.kwh.value).toBe(12450);
    expect(r.fields.kwh.converted).toBe("12.45 mwh → 12450 kWh");
    expect(r.discovered.map((d) => d.label)).toEqual(["Sanctioned load", "Meter no"]);
    expect(r.discovered[0].suggestedField).toBe("contract_demand_kva");
    expect(r.discovered[1].suggestedField).toBeNull();
  });
  it("dictionary matching handles exact synonyms and containment", async () => {
    const { matchDictionary } = await import("@/lib/agents/extractor");
    expect(matchDictionary("Units Consumed (kWh)", dict)).toBe("electricity_kwh");
    expect(matchDictionary("Total kWh billed this month", dict)).toBe("electricity_kwh");
    expect(matchDictionary("Invoice number", dict)).toBeNull();
  });
});
