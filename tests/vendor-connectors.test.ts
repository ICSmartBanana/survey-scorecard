import { describe, it, expect } from "vitest";
import { planTargets } from "@/lib/agents/data-agent";
import { manageableConnectors, connectorPagePath } from "@/lib/connectors/access";
import { parseEndpointMappings, parseMappingsJson } from "@/lib/connectors/manage";
import { erpKpis, qmsQuality } from "@/lib/demo-systems";
import { crossChecks } from "@/lib/crosscheck";
import { SUPPLIER_QUALITY } from "@/lib/gallery";
import { periodContaining } from "@/lib/periods";

const keys = (qs: { key: string }[]) => qs.map((q) => q.key);

describe("data agent scoping", () => {
  it("org scope: org connectors fill org questions only; vendor questions only when asked and empty", () => {
    const p = planTargets(SUPPLIER_QUALITY, {}, {}, {});
    expect(keys(p.org)).toContain("on_time_delivery");
    expect(keys(p.org)).not.toContain("supplier_on_time_delivery");
    expect(p.vendor).toEqual([]);
    const asked = planTargets(SUPPLIER_QUALITY, { supplier_parts_delivered: 10 }, { supplier_parts_delivered: { source: "vendor" } }, { includeVendorQuestions: true });
    expect(keys(asked.org)).toContain("supplier_on_time_delivery");
    expect(keys(asked.vendor)).toContain("supplier_on_time_delivery");
    expect(keys(asked.vendor)).not.toContain("supplier_parts_delivered"); // not empty
  });

  it("vendor scope: only vendor-answered questions, never org ones, never what the vendor typed or a reviewer corrected", () => {
    const p = planTargets(SUPPLIER_QUALITY,
      { supplier_on_time_delivery: 97, supplier_parts_delivered: 12000, capacity_next_q: 100 },
      { supplier_on_time_delivery: { source: "vendor" }, supplier_parts_delivered: { source: "connector" }, capacity_next_q: { source: "reviewer" } },
      { scope: "vendor", includeVendorQuestions: true });
    expect(p.org).toEqual([]);
    expect(keys(p.vendor)).toContain("supplier_parts_delivered"); // connector values can be refreshed
    expect(keys(p.vendor)).not.toContain("supplier_on_time_delivery"); // vendor-typed
    expect(keys(p.vendor)).not.toContain("capacity_next_q"); // reviewer
    expect(keys(p.vendor)).not.toContain("collaboration"); // matrix isn't fillable
    expect(p.vendor.every((q) => q.answeredBy !== "org")).toBe(true);
    // A vendor who cleared their own answer can have it filled again.
    expect(keys(planTargets(SUPPLIER_QUALITY, { supplier_on_time_delivery: "" }, { supplier_on_time_delivery: { source: "vendor" } }, { scope: "vendor" }).vendor)).toContain("supplier_on_time_delivery");
  });
});

describe("connector access", () => {
  it("vendor admins manage only their vendor's connectors; contributors and viewers none", () => {
    expect(manageableConnectors({ orgId: "o", role: "VENDOR_ADMIN", vendorId: "v" })).toEqual({ orgId: "o", vendorId: "v" });
    expect(manageableConnectors({ orgId: "o", role: "VENDOR_CONTRIBUTOR", vendorId: "v" })).toBeNull();
    expect(manageableConnectors({ orgId: "o", role: "VENDOR_ADMIN", vendorId: null })).toBeNull();
    expect(manageableConnectors({ orgId: "o", role: "ADMIN", vendorId: null })).toEqual({ orgId: "o" });
    expect(manageableConnectors({ orgId: "o", role: "REVIEWER", vendorId: null })).toBeNull();
    expect(connectorPagePath({ role: "VENDOR_ADMIN" }, "c1")).toBe("/portal/connectors/c1");
    expect(connectorPagePath({ role: "OWNER" }, "c1")).toBe("/connectors/c1");
  });
  it("parses mappings", () => {
    expect(parseEndpointMappings("deliveries.on_time_pct -> on_time_delivery_pct\n\nx -> y kWh\nbad")).toEqual([{ path: "deliveries.on_time_pct", field: "on_time_delivery_pct" }, { path: "x", field: "y", unit: "kWh" }]);
    expect(parseMappingsJson('[{"tool":"t","field":"f"}]')).toEqual([{ tool: "t", field: "f" }]);
    expect(() => parseMappingsJson("{}")).toThrow();
    expect(() => parseMappingsJson('[{"tool":"t"}]')).toThrow();
  });
});

describe("demo supplier ERP", () => {
  it("is deterministic, close to the QMS, and sometimes trips a cross-check", () => {
    expect(erpKpis("NW-102", "2026-07-01", "2026-09-30")).toEqual(erpKpis("NW-102", "2026-07-01", "2026-09-30"));
    let fired = 0, total = 0;
    for (const code of ["NW-102", "ZP-221", "KL-310", "BP-415"]) for (let q = 0; q < 8; q++) {
      const p = periodContaining("QUARTERLY", new Date(Date.UTC(2024, q * 3 + 1, 15)));
      const from = p.start.toISOString().slice(0, 10), to = p.end.toISOString().slice(0, 10);
      const qms = qmsQuality(code, from, to), erp = erpKpis(code, from, to);
      expect(Math.abs(erp.deliveries.parts_shipped - qms.parts.delivered) / qms.parts.delivered).toBeLessThan(0.2);
      expect(erp.deliveries.on_time_pct).toBeLessThanOrEqual(100);
      const cs = crossChecks(SUPPLIER_QUALITY,
        { on_time_delivery: qms.on_time_delivery_pct, parts_delivered: qms.parts.delivered, supplier_on_time_delivery: erp.deliveries.on_time_pct, supplier_parts_delivered: erp.deliveries.parts_shipped }, {}, 10);
      expect(cs).toHaveLength(2);
      total++; if (cs.some((c) => !c.ok)) fired++;
    }
    expect(fired).toBeGreaterThan(0);
    expect(fired).toBeLessThan(total);
  });
});
