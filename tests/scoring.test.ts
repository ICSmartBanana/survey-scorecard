import { describe, it, expect } from "vitest";
import { computeScore, applyScoring } from "@/lib/scoring";
import type { TemplateDefinition } from "@/lib/types";

const def: TemplateDefinition = {
  sections: [{ id: "s", title: "S", questions: [
    { key: "kwh", label: "kWh", type: "number" },
    { key: "renewable_kwh", label: "Renewable kWh", type: "number" },
    { key: "iso", label: "ISO 14001", type: "radio", options: [{ value: "yes", label: "Yes", score: 100 }, { value: "no", label: "No", score: 0 }] },
    { key: "on_time", label: "On-time %", type: "number" },
  ] }],
  metrics: [{ key: "renewable_share", expression: "renewable_kwh / kwh * 100" }],
};

describe("scoring", () => {
  it("applies scoring methods", () => {
    expect(applyScoring(50, { method: "linear", min: 0, max: 100, higherIsBetter: true })).toBe(50);
    expect(applyScoring(20, { method: "linear", min: 0, max: 100, higherIsBetter: false })).toBe(80);
    expect(applyScoring(150, { method: "linear", min: 0, max: 100, higherIsBetter: true })).toBe(100);
    expect(applyScoring(92, { method: "bands", bands: [{ gte: 95, score: 100 }, { gte: 90, score: 75 }, { gte: 0, score: 20 }] })).toBe(75);
    expect(applyScoring(3, { method: "bands", higherIsBetter: false, bands: [{ gte: 1, score: 100 }, { gte: 5, score: 50 }, { gte: 1e9, score: 0 }] })).toBe(50);
    expect(applyScoring(4, { method: "formula", expression: "value * 10" })).toBe(40);
  });

  it("computes weighted nested groups and re-normalises missing data", () => {
    const out = computeScore(
      def,
      [
        { key: "renew", name: "Renewable share", groupKey: "env", weight: 2, expression: "renewable_share", scoring: { method: "linear", min: 0, max: 100, higherIsBetter: true } },
        { key: "iso", name: "ISO 14001", groupKey: "env", weight: 1, expression: "score(iso)", scoring: { method: "formula", expression: "value" } },
        { key: "otd", name: "On-time delivery", groupKey: "ops", weight: 1, expression: "on_time", scoring: { method: "linear", min: 80, max: 100, higherIsBetter: true } },
      ],
      [
        { key: "esg", name: "ESG", weight: 1 },
        { key: "env", name: "Environment", parentKey: "esg", weight: 1 },
        { key: "ops", name: "Operations", weight: 1 },
      ],
      { kwh: 1000, renewable_kwh: 400, iso: "yes", on_time: "" },
    );
    expect(out.metrics.renewable_share).toBe(40);
    expect(out.parameters.renew.score).toBe(40);
    expect(out.groups.env.score).toBeCloseTo((40 * 2 + 100) / 3);
    expect(out.groups.esg.score).toBeCloseTo(60);
    expect(out.groups.ops.score).toBeNull();
    expect(out.total).toBe(60); // ops missing => excluded
    expect(out.coverage).toBe(0.5);
    expect(out.grade).toBe("C");
  });
});
