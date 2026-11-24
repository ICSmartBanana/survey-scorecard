import { describe, it, expect } from "vitest";
import { applyFilters, crossTab, filterParams, parseFilters } from "@/lib/results";
import type { Question, TemplateDefinition } from "@/lib/types";

const region: Question = { key: "region", label: "Region", type: "radio", options: [{ value: "eu", label: "EU" }, { value: "us", label: "US" }] };
const tools: Question = { key: "tools", label: "Tools", type: "checkbox", allowOther: true, options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] };
const ok: Question = { key: "ok", label: "OK?", type: "boolean" };
const def: TemplateDefinition = { sections: [{ id: "s", title: "S", questions: [region, tools, ok, { key: "n", label: "N", type: "number" }] }], metrics: [] };
const d = (s: string) => new Date(s);
const subs = [
  { id: 1, answers: { region: "eu", tools: ["a", "b"], ok: true }, submittedAt: d("2026-01-10T12:00:00Z") },
  { id: 2, answers: { region: "eu", tools: ["a"], ok: false }, submittedAt: d("2026-02-01T00:00:00Z") },
  { id: 3, answers: { region: "us", tools: ["b", "__other"], ok: true }, submittedAt: d("2026-02-28T23:59:00Z") },
  { id: 4, answers: { region: "us" }, submittedAt: null },
];

describe("results filters", () => {
  it("parses only valid filters", () => {
    expect(parseFilters(def, { fq: "region:eu", from: "2026-01-01", to: "bad" })).toEqual({ answer: { key: "region", value: "eu" }, from: "2026-01-01" });
    expect(parseFilters(def, { fq: "region:zz" })).toEqual({});
    expect(parseFilters(def, { fq: "n:3" })).toEqual({});
    expect(parseFilters(def, new URLSearchParams("fq=ok:true&to=2026-02-01"))).toEqual({ answer: { key: "ok", value: "true" }, to: "2026-02-01" });
    expect(filterParams({ answer: { key: "region", value: "eu" }, to: "2026-02-01" })).toEqual({ fq: "region:eu", to: "2026-02-01" });
  });

  it("filters by answer (incl. multi-select and boolean) and inclusive date range", () => {
    const ids = (f: Parameters<typeof applyFilters>[2]) => applyFilters(def, subs, f).map((s) => s.id);
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ answer: { key: "region", value: "us" } })).toEqual([3, 4]);
    expect(ids({ answer: { key: "tools", value: "b" } })).toEqual([1, 3]);
    expect(ids({ answer: { key: "ok", value: "true" } })).toEqual([1, 3]);
    expect(ids({ from: "2026-02-01" })).toEqual([2, 3]);
    expect(ids({ to: "2026-02-01" })).toEqual([1, 2]);
    expect(ids({ from: "2026-02-28", to: "2026-02-28" })).toEqual([3]);
    expect(ids({ answer: { key: "region", value: "eu" }, from: "2026-01-11" })).toEqual([2]);
  });

  it("cross-tabs two choice questions with row percentages", () => {
    const t = crossTab(region, tools, subs.map((s) => s.answers as Record<string, unknown>));
    expect(t.n).toBe(3);
    expect(t.columns.map((c) => [c.value, c.total])).toEqual([["a", 2], ["b", 2], ["__other", 1]]);
    expect(t.rows[0]).toMatchObject({ value: "eu", counts: [2, 1, 0], total: 2, pct: [100, 50, 0] });
    expect(t.rows[1]).toMatchObject({ value: "us", counts: [0, 1, 1], total: 1, pct: [0, 100, 100] });
    const b = crossTab(ok, region, subs.map((s) => s.answers as Record<string, unknown>));
    expect(b.rows.map((r) => r.counts)).toEqual([[1, 1], [1, 0]]);
    expect(b.rows[0].pct).toEqual([50, 50]);
    expect(crossTab(region, ok, []).rows[0].pct).toEqual([null, null]);
  });
});
