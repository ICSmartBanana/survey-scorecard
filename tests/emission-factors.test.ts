import { describe, it, expect } from "vitest";
import { EMISSION_FACTORS, countryCode, efValue, findFactor } from "@/lib/emission-factors";
import { evaluate, evaluateNumber, validate } from "@/lib/formula";
import { computeScore } from "@/lib/scoring";
import { GALLERY } from "@/lib/gallery";
import { BRSR_CORE_VALUE_CHAIN, CBAM_SUPPLIER, SUPPLIER_CONDUCT, SUPPLIER_GHG, VSME_BASIC } from "@/lib/gallery-regulatory";
import { STARTER_FIELDS } from "@/lib/starter";
import { validateTemplate } from "@/lib/validate-template";
import { allQuestions } from "@/lib/types";

const metricsOf = (def: typeof SUPPLIER_GHG, answers: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  computeScore(def, [], [], answers, extra).metrics;

describe("emission factor library", () => {
  it("has sourced entries for the required countries and fuels", () => {
    for (const cc of ["IN", "CN", "US", "GB", "DE", "FR", "VN", "TH", "ID", "BD", "TR", "MX", "BR", "JP", "KR"]) expect(findFactor(`grid_${cc}`), cc).toBeDefined();
    for (const k of ["diesel_l", "petrol_l", "lpg_l", "natural_gas_kwh", "coal_t", "fuel_oil_l"]) expect(findFactor(k), k).toBeDefined();
    for (const f of EMISSION_FACTORS) {
      expect(f.value, f.key).toBeGreaterThan(0);
      expect(f.source, f.key).toBeTruthy();
      expect(f.url, f.key).toMatch(/^https:\/\//);
      expect(f.year, f.key).toBeGreaterThanOrEqual(2020);
    }
    expect(new Set(EMISSION_FACTORS.map((f) => f.key)).size).toBe(EMISSION_FACTORS.length);
  });

  it("normalises country names and codes", () => {
    expect(countryCode("in")).toBe("IN");
    expect(countryCode("India")).toBe("IN");
    expect(countryCode("UK")).toBe("GB");
    expect(countryCode("Viet Nam")).toBe("VN");
    expect(countryCode("")).toBeNull();
    expect(countryCode("Atlantis")).toBeNull();
    expect(efValue("grid_india")).toBe(0.727);
    expect(efValue("GRID_de")).toBe(0.363);
    expect(efValue("grid_XX")).toBeNaN();
    expect(efValue("unobtainium_kg")).toBeNaN();
  });

  it("ef() works inside formulas", () => {
    expect(evaluateNumber('ef("grid_IN")', {})).toBe(0.727);
    expect(evaluateNumber("ef('diesel_l') * 100", {})).toBeCloseTo(257.082, 3);
    expect(evaluateNumber("ef('grid_' + vendor.country)", { vendor: { country: "VN" } })).toBe(0.6592);
    expect(evaluateNumber('ef("nope")', {})).toBeNaN();
    expect(evaluateNumber("ef('grid_' + vendor.country)", {})).toBeNaN(); // no vendor in context
    expect(validate("electricity_kwh * ef('grid_' + vendor.country)", new Set(["electricity_kwh"]))).toBeNull();
    expect(evaluate("coalesce(ef('grid_ZZ'), 1)", {})).toBe(1);
  });
});

describe("regulatory gallery templates", () => {
  const defs = { VSME_BASIC, BRSR_CORE_VALUE_CHAIN, CBAM_SUPPLIER, SUPPLIER_GHG, SUPPLIER_CONDUCT };

  it("are in the gallery and validate", () => {
    for (const [name, def] of Object.entries(defs)) {
      expect(GALLERY.some((g) => g.definition === def), name).toBe(true);
      expect(validateTemplate(def), name).toEqual([]);
    }
  });

  it("link only to data-dictionary fields that exist", () => {
    const fields = new Set(STARTER_FIELDS.map((f) => f.key));
    for (const [name, def] of Object.entries(defs))
      for (const q of allQuestions(def)) if (q.field) expect(fields.has(q.field), `${name}.${q.key} -> ${q.field}`).toBe(true);
  });

  it("supplier GHG template calculates emissions from the factor library and vendor.country", () => {
    const answers = { electricity_kwh: 100000, renewable_kwh: 20000, diesel_litres: 1000, natural_gas_kwh: 50000, total_revenue: 10000000, revenue_from_us: 2500000 };
    // site country not answered -> falls back to the vendor's country (India)
    const m = metricsOf(SUPPLIER_GHG, answers, { vendor: { country: "IN" } });
    expect(m.grid_ef).toBe(0.727);
    expect(m.scope2_location_calc_tco2e).toBeCloseTo(72.7, 6);
    expect(m.scope2_market_calc_tco2e).toBeCloseTo(58.16, 6);
    expect(m.scope1_calc_tco2e).toBeCloseTo((1000 * 2.57082 + 50000 * 0.18296) / 1000, 6);
    expect(m.allocation_share).toBeCloseTo(0.25, 6);
    expect(m.scope3_cat1_tco2e).toBeCloseTo((m.scope1_calc_tco2e! + m.scope2_market_calc_tco2e!) * 0.25, 6);
    // explicit site country wins over vendor country; supplier factor wins over both
    expect(metricsOf(SUPPLIER_GHG, { ...answers, site_country: "DE" }, { vendor: { country: "IN" } }).grid_ef).toBe(0.363);
    expect(metricsOf(SUPPLIER_GHG, { ...answers, site_country: "DE", supplier_grid_ef: 0.1 }).grid_ef).toBe(0.1);
    // unknown country -> no factor -> no Scope 2 (null, not a wrong number)
    expect(metricsOf(SUPPLIER_GHG, { ...answers, site_country: "other" }).scope2_location_calc_tco2e).toBeNull();
  });

  it("CBAM pack estimates indirect emissions and counts only direct emissions for steel", () => {
    const base = { installation_country: "IN", see_direct: 2.1, electricity_mwh_per_t: 0.5, quantity_supplied_t: 100, carbon_price_paid: "false" };
    const steel = metricsOf(CBAM_SUPPLIER, { ...base, goods_sector: "iron_steel" });
    expect(steel.see_indirect_used).toBeCloseTo(0.3635, 6);
    expect(steel.see_total).toBeCloseTo(2.4635, 6);
    expect(steel.see_cbam_relevant).toBeCloseTo(2.1, 6);
    expect(steel.embedded_supplied_tco2e).toBeCloseTo(210, 6);
    expect(steel.carbon_price_paid_total).toBe(0);
    const cement = metricsOf(CBAM_SUPPLIER, { ...base, goods_sector: "cement", see_indirect: 0.05, carbon_price_paid: true, carbon_price_per_t: 3 });
    expect(cement.see_cbam_relevant).toBeCloseTo(2.15, 6);
    expect(cement.carbon_price_paid_total).toBe(300);
  });

  it("BRSR and VSME intensities compute", () => {
    const b = metricsOf(BRSR_CORE_VALUE_CHAIN, { revenue_inr_cr: 50, scope1_tco2e: 100, electricity_kwh: 200000, energy_total_gj: 5000, lost_time_injuries: 1, hours_worked: 500000, gross_wages_total_inr: 1e7, gross_wages_female_inr: 2.5e6 }, { vendor: { country: null } });
    expect(b.scope2_used_tco2e).toBeCloseTo(145.4, 6); // defaults to India grid factor
    expect(b.ghg_intensity).toBeCloseTo(245.4 / 50, 6);
    expect(b.ltifr).toBeCloseTo(2, 6);
    expect(b.female_wages_pct).toBeCloseTo(25, 6);
    const v = metricsOf(VSME_BASIC, { scope1_tco2e: 40, scope2_location_tco2e: 60, turnover_eur: 5000000, electricity_mwh: 300, electricity_renewable_mwh: 75 });
    expect(v.ghg_intensity_per_meur).toBeCloseTo(20, 6);
    expect(v.renewable_energy_share).toBeCloseTo(25, 6);
  });

  it("due-diligence scores combine option scores", () => {
    const m = metricsOf(SUPPLIER_CONDUCT, { age_verification: "yes", recruitment_fees: "never", id_retention: "no", freedom_to_leave: "yes", grievances_received: 4, grievances_resolved: 3, policy_topics: ["forced_labour", "child_labour"] });
    expect(m.forced_labour_controls).toBe(100);
    expect(m.grievance_resolution_pct).toBe(75);
    expect(m.policy_coverage).toBe(30);
  });
});
