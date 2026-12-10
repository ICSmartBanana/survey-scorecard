import { describe, expect, it } from "vitest";
import { applyPreferencePatch, DEFAULT_PREFERENCES, parsePreferences } from "@/lib/preferences";
import { TOURS, tourFor } from "@/lib/tours";

describe("preferences", () => {
  it("defaults hints on and the one-at-a-time view", () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ hints: "nope", surveyView: "weird" })).toEqual(DEFAULT_PREFERENCES);
  });
  it("applies only valid keys", () => {
    const p = applyPreferencePatch(DEFAULT_PREFERENCES, { hints: false, surveyView: "form", role: "OWNER", tourDone: "org-dashboard" });
    expect(p).toEqual({ hints: false, surveyView: "form", toursDone: ["org-dashboard"] });
    expect(applyPreferencePatch(p, { tourDone: "org-dashboard" }).toursDone).toEqual(["org-dashboard"]);
    expect(applyPreferencePatch(p, { tourDone: "<script>" }).toursDone).toEqual(["org-dashboard"]);
    expect(applyPreferencePatch(p, { resetTours: true }).toursDone).toEqual([]);
  });
});

describe("tours", () => {
  it("finds the tour for a screen and audience", () => {
    expect(tourFor("org", "/reviews/abc123")?.id).toBe("org-review");
    expect(tourFor("org", "/reviews")?.id).toBe("org-reviews");
    expect(tourFor("vendor", "/portal")?.id).toBe("vendor-portal");
    expect(tourFor("respondent", "/s/tok_1")?.id).toBe("survey");
    expect(tourFor("vendor", "/reviews/abc")).toBeUndefined();
  });
  it("has unique ids, steps, and quick links that point at a step target", () => {
    expect(new Set(TOURS.map((t) => t.id)).size).toBe(TOURS.length);
    for (const t of TOURS) {
      expect(t.steps.length).toBeGreaterThan(0);
      expect(t.id).toMatch(/^[a-z0-9:_-]{1,64}$/);
      for (const q of t.quick) expect(t.steps.map((s) => s.target)).toContain(q.target);
    }
  });
});
