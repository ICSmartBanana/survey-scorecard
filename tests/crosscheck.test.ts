import { describe, it, expect } from "vitest";
import { crossChecks, crossCheckTolerance, describeCrossCheck, relativeDiffPct, toNumber } from "@/lib/crosscheck";
import type { TemplateDefinition } from "@/lib/types";

const def: TemplateDefinition = {
  sections: [
    { id: "sys", title: "Ours", questions: [
      { key: "on_time_delivery", label: "On-time delivery", type: "number", unit: "%", answeredBy: "org", field: "on_time_delivery_pct" },
      { key: "parts_delivered", label: "Parts delivered", type: "number", answeredBy: "org", field: "parts_delivered" },
      { key: "energy", label: "Energy", type: "number", unit: "kWh", answeredBy: "org" },
      { key: "ppap", label: "PPAP", type: "select", answeredBy: "org", field: "ppap_status", options: [] },
    ] },
    { id: "sup", title: "Theirs", questions: [
      { key: "supplier_otd", label: "Your on-time delivery %", type: "number", unit: "%", field: "on_time_delivery_pct" },
      { key: "supplier_parts", label: "Parts you delivered", type: "number", field: "parts_delivered" },
      { key: "energy_mwh", label: "Energy (MWh)", type: "number", unit: "MWh", field: "energy" },
      { key: "supplier_ppap", label: "PPAP", type: "text", field: "ppap_status" },
      { key: "unrelated", label: "Other", type: "number" },
    ] },
  ],
  metrics: [],
};

describe("cross-checks", () => {
  it("uses a symmetric relative difference", () => {
    expect(relativeDiffPct(98, 88.5)).toBeCloseTo(-10.19, 2);
    expect(relativeDiffPct(100, 110)).toBeCloseTo(9.52, 2);
    expect(relativeDiffPct(0, 0)).toBe(0);
    expect(relativeDiffPct(0, 5)).toBe(200);
  });

  it("pairs vendor and org questions by dictionary field (falling back to key) and flags beyond tolerance", () => {
    const answers = { on_time_delivery: 88.5, supplier_otd: 98, parts_delivered: 10000, supplier_parts: "10,200", energy: 1500, energy_mwh: 1.2, ppap: "approved", supplier_ppap: "approved", unrelated: 5 };
    const meta = { on_time_delivery: { source: "connector", connector: "Acme Quality System · Supplier quality" } };
    const cs = crossChecks(def, answers, meta, 10);
    expect(cs.map((c) => c.field)).toEqual(["on_time_delivery_pct", "parts_delivered", "energy"]);
    const otd = cs[0];
    expect(otd.ok).toBe(false);
    expect(otd.orgSource).toBe("Acme Quality System");
    expect(otd.diffPct).toBeCloseTo(-10.19, 2);
    expect(describeCrossCheck(otd)).toBe("Supplier reported 98%; Acme Quality System says 88.5% (−10.2%)");
    expect(cs[1].ok).toBe(true); // 10,200 vs 10,000 → −1.98%
    expect(cs[1].orgSource).toBeNull();
    expect(describeCrossCheck(cs[1], "our systems")).toBe("Supplier reported 10,200; our systems says 10,000 (−2.0%)");
    // 1.2 MWh is converted to 1200 kWh before comparing with 1500 kWh → +22.2%
    expect(cs[2].vendorValue).toBe(1200);
    expect(cs[2].ok).toBe(false);
  });

  it("skips missing / non-numeric values and respects a wider tolerance", () => {
    expect(crossChecks(def, { on_time_delivery: 88.5 }, {}, 10)).toEqual([]);
    expect(crossChecks(def, { on_time_delivery: "n/a", supplier_otd: 98 }, {}, 10)).toEqual([]);
    expect(crossChecks(def, { on_time_delivery: 88.5, supplier_otd: 98 }, {}, 15)[0].ok).toBe(true);
  });

  it("reads the org tolerance setting with a default of 10", () => {
    expect(crossCheckTolerance(null)).toBe(10);
    expect(crossCheckTolerance({})).toBe(10);
    expect(crossCheckTolerance({ crossCheckTolerancePct: 5 })).toBe(5);
    expect(crossCheckTolerance({ crossCheckTolerancePct: "7.5" })).toBe(7.5);
    expect(crossCheckTolerance({ crossCheckTolerancePct: -1 })).toBe(10);
    expect(toNumber("1,234.5")).toBe(1234.5);
    expect(toNumber("")).toBeNull();
    expect(toNumber(true)).toBeNull();
  });
});
