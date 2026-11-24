import { describe, it, expect } from "vitest";
import { retentionCutoff } from "@/lib/scheduler";
describe("retention", () => {
  it("never goes below 24 months", () => {
    expect(retentionCutoff(6, new Date("2026-11-24T00:00:00Z")).toISOString().slice(0, 10)).toBe("2024-11-24");
    expect(retentionCutoff(36, new Date("2026-11-24T00:00:00Z")).toISOString().slice(0, 10)).toBe("2023-11-24");
  });
});
