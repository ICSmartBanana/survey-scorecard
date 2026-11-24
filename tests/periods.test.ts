import { describe, it, expect } from "vitest";
import { duePeriods, periodContaining } from "@/lib/periods";

const d = (s: string) => new Date(s + "T00:00:00Z");

describe("periods", () => {
  it("computes period keys", () => {
    expect(periodContaining("MONTHLY", d("2026-11-24")).key).toBe("2026-11");
    expect(periodContaining("QUARTERLY", d("2026-11-24")).key).toBe("2026-Q4");
    expect(periodContaining("YEARLY", d("2026-11-24")).key).toBe("2026");
  });
  it("issues the last completed period first, then each period as it ends", () => {
    const ps = duePeriods("MONTHLY", d("2026-09-15"), null, d("2026-11-24"));
    expect(ps.map((p) => p.key)).toEqual(["2026-08", "2026-09", "2026-10"]);
    expect(ps[0].issueDate.toISOString()).toBe("2026-09-15T00:00:00.000Z");
    expect(ps[1].issueDate.toISOString()).toBe("2026-10-01T00:00:00.000Z");
  });
  it("starting on a boundary collects the period just ended", () => {
    expect(duePeriods("QUARTERLY", d("2026-10-01"), null, d("2026-11-24")).map((p) => p.key)).toEqual(["2026-Q3"]);
  });
  it("one-time campaigns", () => {
    expect(duePeriods("ONCE", d("2026-12-01"), null, d("2026-11-24"))).toEqual([]);
    expect(duePeriods("ONCE", d("2026-11-01"), null, d("2026-11-24"))[0].key).toBe("ONCE");
  });
});
