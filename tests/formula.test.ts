import { describe, it, expect } from "vitest";
import { evaluate, evaluateAll, validate, references, FormulaError } from "@/lib/formula";

describe("formula engine", () => {
  it("does arithmetic with precedence", () => {
    expect(evaluate("1 + 2 * 3", {})).toBe(7);
    expect(evaluate("(1 + 2) * 3", {})).toBe(9);
    expect(evaluate("2 ^ 3 ^ 2", {})).toBe(512);
    expect(evaluate("-2 ^ 2", {})).toBe(-4);
    expect(evaluate("10 % 4", {})).toBe(2);
  });
  it("resolves identifiers and dotted paths", () => {
    expect(evaluate("kwh / employees", { kwh: 1000, employees: 4 })).toBe(250);
    expect(evaluate("prev.kwh", { prev: { kwh: 9 } })).toBe(9);
    expect(evaluate("missing.x", {})).toBe(null);
  });
  it("blocks prototype access", () => {
    expect(evaluate("constructor", {})).toBe(null);
    expect(evaluate("a.constructor.name", { a: {} })).toBe(null);
  });
  it("handles logic, ternary and functions", () => {
    expect(evaluate("a > 3 && b == 'x' ? 1 : 0", { a: 4, b: "x" })).toBe(1);
    expect(evaluate("if(certified, 100, 20)", { certified: false })).toBe(20);
    expect(evaluate("max(1, 5, 3) + min(4, 2)", {})).toBe(7);
    expect(evaluate("sum(list) / count(list)", { list: [2, 4, 6] })).toBe(4);
    expect(evaluate("contains(certs, 'ISO14001')", { certs: ["ISO9001", "ISO14001"] })).toBe(true);
    expect(evaluate("round(pct_change(110, 100), 1)", {})).toBe(10);
    expect(evaluate("coalesce(x, 5)", { x: null })).toBe(5);
    expect(evaluate("days(r)", { r: { start: "2026-01-01", end: "2026-01-31" } })).toBe(31);
    expect(evaluate("score(q)", { __scores: { q: 40 } })).toBe(40);
  });
  it("divide by zero yields NaN not Infinity", () => {
    expect(Number.isNaN(evaluate("1/0", {}) as number)).toBe(true);
  });
  it("reports errors", () => {
    expect(() => evaluate("1 +", {})).toThrow(FormulaError);
    expect(() => evaluate("hack(1)", {})).toThrow(/Unknown function/);
    expect(validate("a + b", new Set(["a"]))).toMatch(/Unknown field.*b/);
    expect(validate("a + prev.a", new Set(["a"]))).toBeNull();
    expect(references("x * if(y, z, 1)")).toEqual(["x", "y", "z"]);
  });
  it("evaluates dependent formulas in order and detects cycles", () => {
    const r = evaluateAll([{ key: "c", expression: "b * 2" }, { key: "b", expression: "a + 1" }], { a: 1 });
    expect(r).toEqual({ c: 4, b: 2 });
    expect(() => evaluateAll([{ key: "x", expression: "y" }, { key: "y", expression: "x" }], {})).toThrow(/Circular/);
  });
});
