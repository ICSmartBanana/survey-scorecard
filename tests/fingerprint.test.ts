import { describe, it, expect } from "vitest";
import { fingerprint, compareFingerprints, findNearDuplicates, numbers, words, sketchSimilarity, type FingerprintCandidate } from "@/lib/agents/fingerprint";
import { billLines } from "@/lib/demo-pdf";

const bill = (account: string, periodEnd: string, kwh: number, renewable: number) =>
  billLines({ account, periodEnd, kwh, renewable, substation: "Peenya 66kV", amount: Math.round(kwh * 7.9 * 100) / 100 }).join("\n");

const LOREM = Array.from({ length: 400 }, (_, i) => `clause${i % 97} applies to service ${i} under section ${(i * 7) % 31}`).join(" ");

describe("text fingerprint", () => {
  it("normalises words and numbers", () => {
    expect(words("Units consumed (kWh): 12,450.")).toEqual(["units", "consumed", "kwh", "12450"]);
    expect(numbers("Bill date: 2026-09-30, total 98,212.50, clause 4.2 and 750")).toEqual(["20260930", "98212.50"]);
  });

  it("skips very short texts", () => {
    expect(fingerprint("too short")).toBeNull();
    expect(fingerprint("")).toBeNull();
  });

  it("identical text is 100% similar; unrelated text is not", () => {
    const a = fingerprint(bill("Northwind Components Pvt Ltd", "2026-09-30", 41230, 9800))!;
    expect(compareFingerprints(a, a)).toMatchObject({ text: 1, similar: true });
    const other = fingerprint(LOREM)!;
    expect(compareFingerprints(a, other).similar).toBe(false);
    expect(compareFingerprints(a, other).text).toBeLessThan(0.1);
  });

  it("same-template bills for different vendors or periods are NOT near-duplicates", () => {
    const a = fingerprint(bill("Northwind Components Pvt Ltd", "2026-09-30", 41230, 9800))!;
    const otherVendor = fingerprint(bill("Zenith Plastics Pvt Ltd", "2026-09-30", 38710, 5100))!;
    const otherPeriod = fingerprint(bill("Northwind Components Pvt Ltd", "2026-06-30", 40110, 9100))!;
    expect(compareFingerprints(a, otherVendor).similar).toBe(false);
    expect(compareFingerprints(a, otherPeriod).similar).toBe(false);
  });

  it("a reused bill with only the name changed is a near-duplicate", () => {
    const a = fingerprint(bill("Northwind Components Pvt Ltd", "2026-09-30", 41230, 9800))!;
    const edited = fingerprint(bill("Zenith Plastics Pvt Ltd", "2026-09-30", 41230, 9800))!;
    const r = compareFingerprints(a, edited);
    expect(r.similar).toBe(true);
    expect(r.numbers).toBe(1);
  });

  it("long boilerplate with different figures is not a near-duplicate; with the same figures it is", () => {
    const doc = (acct: string, kwh: number, amt: number) => `Statement for ${acct}\nMeter 77${kwh} reading ${kwh} amount ${amt} due 2026-10-15 ref ${kwh * 3}\n${LOREM}`;
    const a = fingerprint(doc("Northwind", 41230, 325717))!;
    const b = fingerprint(doc("Zenith", 38710, 305809))!;
    expect(compareFingerprints(a, b).text).toBeGreaterThan(0.85); // wording alone would match…
    expect(compareFingerprints(a, b).similar).toBe(false); // …but the numbers differ
    const c = fingerprint(doc("Zenith", 41230, 325717))!;
    expect(compareFingerprints(a, c).similar).toBe(true);
  });

  it("bottom-k estimate is close to the true Jaccard for large sets", () => {
    const A = Array.from({ length: 2000 }, (_, i) => `x${i}`), B = Array.from({ length: 2000 }, (_, i) => `x${i + 400}`); // J = 1600/2400
    const fa = fingerprint(A.join(" "))!, fb = fingerprint(B.join(" "))!;
    const est = compareFingerprints(fa, fb).text;
    expect(Math.abs(est - 1600 / 2400)).toBeLessThan(0.15);
    expect(sketchSimilarity([], [1], 4)).toBe(0);
  });
});

describe("findNearDuplicates", () => {
  const base = fingerprint(bill("Northwind Components Pvt Ltd", "2026-09-30", 41230, 9800))!;
  const cand = (over: Partial<FingerprintCandidate>): FingerprintCandidate => ({ id: "c", sha256: "other", vendorId: "v2", vendorName: "Zenith Plastics", periodKey: "2026-Q2", fingerprint: base, ...over });
  const self = { sha256: "mine", vendorId: "v1", periodKey: "2026-Q3" };

  it("reports matches from other vendors and other periods", () => {
    expect(findNearDuplicates(base, self, [cand({})])).toEqual([{ attachmentId: "c", vendorName: "Zenith Plastics", sameVendor: false, periodKey: "2026-Q2", similarity: 1 }]);
    expect(findNearDuplicates(base, self, [cand({ vendorId: "v1", vendorName: "Northwind", periodKey: "2026-Q2" })])[0].sameVendor).toBe(true);
  });

  it("ignores exact sha256 copies, same vendor+period re-uploads, and rows without fingerprints", () => {
    expect(findNearDuplicates(base, self, [
      cand({ sha256: "mine" }), cand({ vendorId: "v1", periodKey: "2026-Q3" }), cand({ fingerprint: undefined }), cand({ fingerprint: { v: 2 } }),
    ])).toEqual([]);
    expect(findNearDuplicates(null, self, [cand({})])).toEqual([]);
  });

  it("returns the best matches first, capped", () => {
    const near = fingerprint(bill("Northwind Components Ltd", "2026-09-30", 41230, 9800))!;
    const r = findNearDuplicates(base, self, [cand({ id: "near", sha256: "s1", fingerprint: near }), cand({ id: "exact", sha256: "s2" }), cand({ id: "x3", sha256: "s3" })], 2);
    expect(r.map((x) => x.attachmentId)).toEqual(["exact", "x3"]);
  });

  it("reports byte-identical candidates once, preferring the oldest (original) copy", () => {
    const r = findNearDuplicates(base, self, [cand({ id: "newer-copy", vendorName: "Zenith Plastics" }), cand({ id: "original", vendorName: "Kaveri Logistics" })]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ attachmentId: "original", vendorName: "Kaveri Logistics" });
  });
});
