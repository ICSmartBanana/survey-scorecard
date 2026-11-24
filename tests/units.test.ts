import { describe, it, expect } from "vitest";
import { convert, normalizeUnit, parseQuantity, normLabel } from "@/lib/units";
describe("units", () => {
  it("normalises unit spellings", () => {
    expect(normalizeUnit("KWh")).toBe("kwh"); expect(normalizeUnit("Kilowatt hours")).toBe("kwh");
    expect(normalizeUnit("Litres")).toBe("l"); expect(normalizeUnit("m³")).toBe("m3"); expect(normalizeUnit("MT")).toBe("t");
    expect(normalizeUnit("bananas")).toBeNull();
  });
  it("converts within a family only", () => {
    expect(convert(12.45, "MWh", "kWh")).toBe(12450);
    expect(convert(2, "m3", "litres")).toBe(2000);
    expect(convert(1500, "kg", "tonnes")).toBe(1.5);
    expect(convert(5, "kWh", "kg")).toBeNull();
    expect(convert(7, null, null)).toBe(7);
  });
  it("parses quantities with units", () => {
    expect(parseQuantity("12,450 kWh")).toEqual({ value: 12450, unit: "kwh" });
    expect(parseQuantity("Energy used: 12.45 MWh")).toEqual({ value: 12.45, unit: "mwh" });
    expect(normLabel("Units Consumed (kWh)")).toBe("units consumed");
  });
});
