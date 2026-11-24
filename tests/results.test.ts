import { describe, it, expect } from "vitest";
import { summarize, exportTable, toCsv } from "@/lib/results";
import type { Question, TemplateDefinition } from "@/lib/types";

describe("results analytics", () => {
  it("computes NPS", () => {
    const q: Question = { key: "nps", label: "NPS", type: "nps" };
    const s = summarize(q, [9, 10, 8, 3, 6, 10].map((nps) => ({ nps })));
    expect(s).toMatchObject({ kind: "nps", n: 6, promoters: 3, passives: 1, detractors: 2, score: 17 });
  });
  it("counts choices including Other", () => {
    const q: Question = { key: "c", label: "C", type: "checkbox", allowOther: true, options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] };
    const s = summarize(q, [{ c: ["a", "b"] }, { c: ["a", "__other"], c__other: "Z" }, {}]);
    expect(s.kind === "choice" && s.counts.map((x) => x.count)).toEqual([2, 1, 1]);
    expect(s.kind === "choice" && s.other).toEqual(["Z"]);
  });
  it("numeric stats and ranking averages", () => {
    expect(summarize({ key: "n", label: "N", type: "number" }, [{ n: 1 }, { n: 3 }, { n: 8 }])).toMatchObject({ mean: 4, median: 3, min: 1, max: 8 });
    const r = summarize({ key: "r", label: "R", type: "ranking", options: [{ value: "x", label: "X" }, { value: "y", label: "Y" }] }, [{ r: ["y", "x"] }, { r: ["y", "x"] }]);
    expect(r.kind === "ranking" && r.items[0]).toMatchObject({ value: "y", avgRank: 1 });
  });
  it("exports matrix rows as separate columns and escapes CSV", () => {
    const def: TemplateDefinition = { sections: [{ id: "s", title: "S", questions: [
      { key: "m", label: "Rate", type: "matrix", rows: [{ value: "q", label: "Quality" }, { value: "p", label: "Price" }], options: [{ value: "1", label: "Bad" }, { value: "5", label: "Good" }] },
      { key: "t", label: "Note", type: "text" },
    ] }], metrics: [] };
    const t = exportTable(def, [{ vendor: { name: "Acme, Inc", code: "A1" }, periodKey: "2026-Q3", status: "SUBMITTED", submittedAt: null, answers: { m: { q: "5", p: "1" }, t: 'say "hi"' } }]);
    expect(t.header.slice(5)).toEqual(["Rate — Quality", "Rate — Price", "Note"]);
    expect(t.rows[0].slice(5)).toEqual(["Good", "Bad", 'say "hi"']);
    expect(toCsv(t.header, t.rows).split("\n")[1]).toContain('"Acme, Inc"');
  });
});
