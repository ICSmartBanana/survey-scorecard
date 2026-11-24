import { describe, it, expect } from "vitest";
import { validateTemplate, validateAnswers } from "@/lib/validate-template";
import { STARTER_TEMPLATE } from "@/lib/starter";
import type { TemplateDefinition } from "@/lib/types";

describe("template validation", () => {
  it("starter template is valid", () => expect(validateTemplate(STARTER_TEMPLATE)).toEqual([]));
  it("catches bad keys, dupes, unknown refs", () => {
    const bad: TemplateDefinition = { sections: [{ id: "a", title: "A", questions: [
      { key: "Bad Key", label: "x", type: "text" },
      { key: "dup", label: "x", type: "number" },
      { key: "dup", label: "y", type: "number", showIf: "nope > 1" },
      { key: "choice", label: "c", type: "radio" },
      { key: "f", label: "f", type: "file", extraction: { fields: [{ key: "k", label: "k", type: "number", prefill: "ghost" }] } },
    ] }], metrics: [{ key: "m", expression: "dup * missing" }] };
    const errs = validateTemplate(bad).join("\n");
    expect(errs).toMatch(/Bad Key/);
    expect(errs).toMatch(/Duplicate question key "dup"/);
    expect(errs).toMatch(/nope/);
    expect(errs).toMatch(/at least one option/);
    expect(errs).toMatch(/ghost/);
    expect(errs).toMatch(/missing/);
  });
});

describe("answer validation", () => {
  it("enforces required, ranges, conditional visibility and files", () => {
    const errs = validateAnswers(STARTER_TEMPLATE, { electricity_kwh: -5, employees: 10, has_hs_policy: "no", code_of_conduct: true, on_time_pct: 120, certifications: [] }, {});
    expect(errs.electricity_kwh).toMatch(/at least 0/);
    expect(errs.on_time_pct).toMatch(/at most 100/);
    expect(errs.site_video).toBeUndefined(); // hidden: policy == no
    expect(errs.has_hs_policy).toBeUndefined();
    const ok = validateAnswers(STARTER_TEMPLATE, { electricity_kwh: 10, employees: 10, has_hs_policy: "yes", code_of_conduct: false }, { electricity_bill: 1 });
    expect(ok).toEqual({});
  });
});
