import { describe, it, expect } from "vitest";
import { STARTER_TEMPLATE, STARTER_PARAMS, STARTER_GROUPS } from "@/lib/starter";
import { computeScore } from "@/lib/scoring";
import { validate } from "@/lib/formula";
import { allQuestions } from "@/lib/types";

describe("starter framework", () => {
  const known = new Set([...allQuestions(STARTER_TEMPLATE).map((q) => q.key), ...STARTER_TEMPLATE.metrics.map((m) => m.key)]);
  it("all formulas reference known fields", () => {
    for (const m of STARTER_TEMPLATE.metrics) expect(validate(m.expression, known), m.key).toBeNull();
    for (const p of STARTER_PARAMS) expect(validate(p.expression, known), p.key).toBeNull();
  });
  it("scores a realistic submission end-to-end", () => {
    const out = computeScore(
      STARTER_TEMPLATE,
      STARTER_PARAMS.map((p) => ({ ...p, groupKey: p.group })),
      STARTER_GROUPS.map((g) => ({ ...g, parentKey: g.parent })),
      { electricity_kwh: 12450, renewable_kwh: 3000, employees: 120, lost_time_injuries: 0, training_hours: 1800, has_hs_policy: "yes",
        certifications: ["iso14001", "iso9001"], code_of_conduct: true, on_time_pct: 96, defect_ppm: 350 },
      { prev: { electricity_kwh: 13000 }, period: { days: 30 } },
    );
    expect(out.metrics.renewable_share).toBeCloseTo(24.1, 1);
    expect(out.parameters.ltifr.score).toBe(100);
    expect(out.total).toBeGreaterThan(50);
    expect(out.coverage).toBe(1);
  });
});

import { GALLERY } from "@/lib/gallery";
import { validateTemplate } from "@/lib/validate-template";
describe("template gallery", () => {
  it("every gallery template is valid", () => {
    for (const g of GALLERY) if (g.definition) expect(validateTemplate(g.definition), g.key).toEqual([]);
  });
});
