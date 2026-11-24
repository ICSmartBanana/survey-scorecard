import { describe, it, expect } from "vitest";
import { groupLines, paramLines, trendGeometry, scoresExportTable, delta } from "@/lib/scorecard";

const groups = {
  env: { name: "Environment", score: 80, weight: 2, parent: null },
  energy: { name: "Energy", score: 70, weight: 1, parent: "env" },
  social: { name: "Social", score: null, weight: 1, parent: null },
};
const prevGroups = { env: { name: "Environment", score: 75.5, weight: 2, parent: null }, energy: { name: "Energy", score: 70, weight: 1, parent: "env" } };

describe("scorecard", () => {
  it("delta rounds and handles missing values", () => {
    expect(delta(80, 75.55)).toBe(4.5);
    expect(delta(null, 3)).toBeNull();
    expect(delta(3, undefined)).toBeNull();
  });

  it("lists groups in tree order with depth and change vs previous", () => {
    const g = groupLines(groups, prevGroups);
    expect(g.map((x) => [x.key, x.depth, x.change])).toEqual([["env", 0, 4.5], ["energy", 1, 0], ["social", 0, null]]);
    expect(groupLines({ orphan: { name: "O", score: 1, weight: 1, parent: "gone" } })[0]).toMatchObject({ key: "orphan", depth: 0, previous: null });
  });

  it("parameter lines carry group names and previous scores", () => {
    const p = paramLines({ kwh: { name: "Energy intensity", raw: 1.2, score: 60, weight: 1, group: "energy" } }, groups, { kwh: { name: "Energy intensity", raw: 1.4, score: 50, weight: 1, group: "energy" } });
    expect(p).toEqual([{ key: "kwh", name: "Energy intensity", group: "Energy", raw: 1.2, score: 60, previous: 50, change: 10, weight: 1 }]);
  });

  it("trend geometry maps 0–100 into the plot area and thins labels", () => {
    const pts = Array.from({ length: 24 }, (_, i) => ({ label: `P${i}`, value: i * 4 }));
    const g = trendGeometry(pts, { width: 400, height: 200, pad: { l: 30, r: 10, t: 10, b: 20 } });
    expect(g.pts[0]).toMatchObject({ x: 30, y: 180 });
    expect(g.pts[23].x).toBe(390);
    expect(g.path.startsWith("M30,180 L")).toBe(true);
    expect(g.xLabels.length).toBeLessThanOrEqual(7);
    expect(g.xLabels.at(-1)?.label).toBe("P23");
    expect(trendGeometry([{ label: "only", value: 150 }], { width: 100, height: 100, pad: { l: 0, r: 0, t: 0, b: 0 } }).pts[0]).toMatchObject({ x: 50, y: 0 });
  });

  it("export table: one column per group in tree order, blanks for unrated vendors", () => {
    const { header, rows } = scoresExportTable(
      [
        { name: "Northwind", code: "NW", category: "Metals", status: "ACTIVE", latest: { periodKey: "2026-Q3", periodEnd: new Date("2026-09-30T00:00:00Z"), total: 78.04, grade: "B", groups, parameters: {} } },
        { name: "New Co", code: null, category: null, status: "ACTIVE", latest: null },
      ],
      [{ key: "social", name: "Social", parentKey: null }, { key: "energy", name: "Energy", parentKey: "env" }, { key: "env", name: "Environment", parentKey: null }],
    );
    expect(header).toEqual(["Vendor", "Code", "Category", "Status", "Period", "Period end", "Score", "Grade", "Social", "Environment", "Environment › Energy"]);
    expect(rows[0]).toEqual(["Northwind", "NW", "Metals", "ACTIVE", "2026-Q3", "2026-09-30", 78, "B", "", 80, 70]);
    expect(rows[1]).toEqual(["New Co", "", "", "ACTIVE", "", "", "", "", "", "", ""]);
  });
});
