import { describe, it, expect } from "vitest";
import { keywordTemplate, repairTemplate } from "@/lib/survey-generator";
import { validateTemplate } from "@/lib/validate-template";
import { allQuestions } from "@/lib/types";

describe("survey generator", () => {
  it("repairs messy model output into a valid template", () => {
    const def = repairTemplate({
      sections: [
        { title: "One", description: null, questions: [
          { key: "Has Policy?", label: "Do you have a policy?", type: "radio", options: [{ value: "Yes", label: "Yes", score: 100 }, { value: "yes", label: "Yes again", score: null }] },
          { key: "has_policy", label: "Explain", type: "textarea", showIf: 'has_policy == "no"' },
          { key: "x", label: "Broken follow-up", type: "text", showIf: "unknown_q > 3" },
          { key: "pick", label: "Pick", type: "select", options: [] },
          { key: "grid", label: "Grid", type: "matrix", options: [{ value: "1", label: "Low" }], rows: [] },
          { key: "value", label: "Reserved key", type: "number", min: 10, max: 5 },
          { key: "stars", label: "Stars", type: "rating", max: 99 },
          { key: "c", label: "Calc", type: "computed" },
          { key: "nolabel", label: "", type: "text" },
          { key: "weird", label: "Weird type", type: "spaceship" },
        ] },
        { title: "Empty", questions: [] },
      ],
      metrics: [{ key: "ratio", label: "Ratio", expression: "stars / 2" }, { key: "bad", label: "Bad", expression: "nope + 1" }, { key: "stars", label: "Clash", expression: "1" }],
    });
    expect(validateTemplate(def)).toEqual([]);
    const qs = allQuestions(def);
    expect(qs.map((q) => q.key)).toEqual(["has_policy", "has_policy_2", "x", "pick", "grid", "value_q", "stars", "weird"]);
    expect(qs[0].options?.map((o) => o.value)).toEqual(["yes", "yes_2"]);
    expect(qs[1].showIf).toBe('has_policy == "no"');
    expect(qs[2].showIf).toBeUndefined();
    expect(qs[3].type).toBe("text");
    expect(qs[4].type).toBe("radio");
    expect(qs[5].max).toBeUndefined();
    expect(qs[6].max).toBe(5);
    expect(qs[7].type).toBe("text");
    expect(def.sections).toHaveLength(1);
    expect(def.metrics.map((m) => m.key)).toEqual(["ratio"]);
  });

  it("never returns an empty template", () => {
    const def = repairTemplate({ nonsense: true });
    expect(validateTemplate(def)).toEqual([]);
    expect(allQuestions(def).length).toBeGreaterThan(0);
  });

  it("builds a sensible keyword template without AI", () => {
    const g = keywordTemplate("Customer satisfaction survey for our support team, plus ISO 27001 security questions");
    expect(validateTemplate(g.definition)).toEqual([]);
    const types = allQuestions(g.definition).map((q) => q.type);
    expect(types).toContain("nps");
    expect(types).toContain("matrix"); // "team" -> engagement topic
    expect(allQuestions(g.definition).some((q) => q.showIf)).toBe(true);
    expect(g.name).toMatch(/^Customer satisfaction/);
    const fallback = keywordTemplate("something unrelated");
    expect(validateTemplate(fallback.definition)).toEqual([]);
    expect(allQuestions(fallback.definition).some((q) => q.key === "comments")).toBe(true);
  });
});
