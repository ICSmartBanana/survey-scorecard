/**
 * Cross-checks: when a supplier-answered question and an org-answered question (filled from our own
 * systems) map to the same data-dictionary field, compare the numbers and flag large differences.
 * Pure logic — no DB access — so the review page and queue can share it.
 */
import { allQuestions, type Question, type TemplateDefinition } from "./types";
import { convert } from "./units";

export const DEFAULT_CROSSCHECK_TOLERANCE_PCT = 10;

export interface CrossCheck {
  field: string;
  vendorKey: string; vendorLabel: string; vendorValue: number;
  orgKey: string; orgLabel: string; orgValue: number;
  unit: string | null;
  /** Name of the system the org value came from (e.g. "Acme Quality System"), if known. */
  orgSource: string | null;
  /** Signed difference of the org value vs the supplier value, relative to their mean (−10.2 = org is 10.2% lower). */
  diffPct: number;
  tolerancePct: number;
  ok: boolean;
}

type MetaEntry = { source?: string; connector?: string; connectorName?: string } | undefined;

/** Reads Organization.settings.crossCheckTolerancePct (default 10). */
export function crossCheckTolerance(settings: unknown): number {
  const v = (settings as { crossCheckTolerancePct?: unknown } | null | undefined)?.crossCheckTolerancePct;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_CROSSCHECK_TOLERANCE_PCT;
}

export function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Symmetric relative difference in percent: (b − a) / mean(|a|, |b|) × 100. 0 when both are 0. */
export function relativeDiffPct(a: number, b: number): number {
  const denom = (Math.abs(a) + Math.abs(b)) / 2;
  if (denom === 0) return 0;
  return ((b - a) / denom) * 100;
}

const NUMERIC = new Set(["number", "slider", "rating", "nps"]);
const fieldOf = (q: Question) => q.field ?? q.key;

function sourceName(m: MetaEntry): string | null {
  if (!m || m.source !== "connector") return null;
  return m.connectorName ?? m.connector?.split(" · ")[0]?.replace(/ \(agent\)$/, "") ?? null;
}

export function crossChecks(def: TemplateDefinition, answers: Record<string, unknown>, meta: Record<string, MetaEntry> = {}, tolerancePct = DEFAULT_CROSSCHECK_TOLERANCE_PCT): CrossCheck[] {
  const qs = allQuestions(def).filter((q) => NUMERIC.has(q.type));
  const org = qs.filter((q) => q.answeredBy === "org");
  const vendor = qs.filter((q) => q.answeredBy !== "org");
  const out: CrossCheck[] = [];
  for (const vq of vendor) {
    const vRaw = toNumber(answers[vq.key]);
    if (vRaw === null) continue;
    for (const oq of org) {
      if (fieldOf(oq) !== fieldOf(vq)) continue;
      const orgValue = toNumber(answers[oq.key]);
      if (orgValue === null) continue;
      // Compare in the org question's unit when both are declared and convertible.
      const vendorValue = vq.unit && oq.unit && vq.unit !== oq.unit ? convert(vRaw, vq.unit, oq.unit) ?? vRaw : vRaw;
      const diffPct = relativeDiffPct(vendorValue, orgValue);
      out.push({
        field: fieldOf(vq), vendorKey: vq.key, vendorLabel: vq.label, vendorValue, orgKey: oq.key, orgLabel: oq.label, orgValue,
        unit: oq.unit ?? vq.unit ?? null, orgSource: sourceName(meta[oq.key]), diffPct, tolerancePct,
        ok: Math.abs(diffPct) <= tolerancePct + 1e-9,
      });
    }
  }
  return out;
}

const fmtNum = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-US") : (+n.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 }));
const withUnit = (n: number, unit: string | null) => (unit === "%" ? `${fmtNum(n)}%` : unit ? `${fmtNum(n)} ${unit}` : fmtNum(n));

/** "Supplier reported 98%; Acme Quality System says 88.5% (−10.2%)" */
export function describeCrossCheck(c: CrossCheck, orgName = "our systems"): string {
  const sign = c.diffPct > 0 ? "+" : c.diffPct < 0 ? "−" : "±";
  return `Supplier reported ${withUnit(c.vendorValue, c.unit)}; ${c.orgSource ?? orgName} says ${withUnit(c.orgValue, c.unit)} (${sign}${Math.abs(c.diffPct).toFixed(1)}%)`;
}
