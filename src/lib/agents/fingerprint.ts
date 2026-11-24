/**
 * Near-duplicate detection for evidence documents (pure functions).
 *
 * A fingerprint is two bottom-k MinHash sketches of the document's extracted text:
 *  - `t`: word 2-shingles (k = 128) — estimates the Jaccard similarity of the wording;
 *  - `n`: distinct numbers (k = 64) — account numbers, readings, amounts, dates.
 * Bills and statements from the same issuer share most of their wording (a template), so text
 * similarity alone would flag every customer of the same utility. Reused or doctored documents keep
 * most of the *numbers* too, so a match needs both: wording ≥ threshold, and — when both documents
 * carry enough numbers — at least half of the numbers in common.
 * Sketches are exact for small sets and unbiased estimates for large ones; stored as base-36 strings
 * inside Attachment.extraction so no schema change is needed.
 */

export interface Fingerprint { v: 1; words: number; t: string; n: string }

const TEXT_K = 128;
const NUM_K = 64;
export const MIN_WORDS = 30;
export const MIN_NUMBERS = 3;
export const NEAR_DUP_THRESHOLD = 0.85;
export const MIN_NUMBER_OVERLAP = 0.5;

/** 32-bit FNV-1a followed by a murmur3 finalizer (better low-bit avalanche for bottom-k). */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}

export function words(text: string): string[] {
  return text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/(\d),(?=\d{3}\b)/g, "$1") // 12,450 -> 12450
    .replace(/[^a-z0-9.]+/g, " ").replace(/(^|\s)\.+|\.+(?=\s|$)/g, " ")
    .split(/\s+/).filter(Boolean);
}

export function numbers(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\d[\d,./-]*\d|\d/g)) {
    const n = m[0].replace(/[,/-]/g, "").replace(/\.0+$/, "");
    if (n.replace(/\D/g, "").length >= 4) out.add(n); // ≥ 4 digits: amounts, readings, dates, ids — not clause numbers
  }
  return [...out];
}

function bottomK(items: Iterable<string>, k: number): number[] {
  const hs = new Set<number>();
  for (const it of items) hs.add(hash32(it));
  return [...hs].sort((a, b) => a - b).slice(0, k);
}
const enc = (hs: number[]) => hs.map((h) => h.toString(36)).join(".");
const dec = (s: string) => (s ? s.split(".").map((x) => parseInt(x, 36)) : []);

export function fingerprint(text: string): Fingerprint | null {
  const w = words(text);
  if (w.length < MIN_WORDS) return null;
  const sh: string[] = [];
  for (let i = 0; i + 1 < w.length; i++) sh.push(w[i] + " " + w[i + 1]);
  return { v: 1, words: w.length, t: enc(bottomK(sh, TEXT_K)), n: enc(bottomK(numbers(text), NUM_K)) };
}

/** Bottom-k Jaccard estimate: among the k smallest hashes of the union, the share present in both. */
export function sketchSimilarity(a: number[], b: number[], k: number): number {
  if (!a.length || !b.length) return 0;
  const sa = new Set(a), sb = new Set(b);
  // Each of the k smallest union hashes, if it belongs to a set, is also among that set's k smallest — so membership is exact.
  const union = [...new Set([...a, ...b])].sort((x, y) => x - y).slice(0, k);
  return union.filter((h) => sa.has(h) && sb.has(h)).length / union.length;
}

export function compareFingerprints(a: Fingerprint, b: Fingerprint): { text: number; numbers: number | null; similar: boolean } {
  const text = sketchSimilarity(dec(a.t), dec(b.t), TEXT_K);
  const na = dec(a.n), nb = dec(b.n);
  const nums = na.length >= MIN_NUMBERS && nb.length >= MIN_NUMBERS ? sketchSimilarity(na, nb, NUM_K) : null;
  return { text, numbers: nums, similar: text >= NEAR_DUP_THRESHOLD && (nums === null || nums >= MIN_NUMBER_OVERLAP) };
}

export function isFingerprint(x: unknown): x is Fingerprint {
  const f = x as Fingerprint | null;
  return !!f && typeof f === "object" && f.v === 1 && typeof f.t === "string" && typeof f.n === "string";
}

export interface FingerprintCandidate { id: string; sha256: string; vendorId: string | null; vendorName: string | null; periodKey: string; fingerprint: unknown }
export interface NearDuplicate { attachmentId: string; vendorName: string; sameVendor: boolean; periodKey: string; similarity: number }

/**
 * Compares a new document against earlier ones (newest first). Skips exact copies (sha256 — reported separately)
 * and documents from the same vendor for the same period (a corrected re-upload is normal).
 */
export function findNearDuplicates(
  fp: Fingerprint | null,
  self: { sha256: string; vendorId: string | null; periodKey: string },
  candidates: FingerprintCandidate[],
  limit = 2,
): NearDuplicate[] {
  if (!fp) return [];
  // One hit per distinct file: candidates arrive newest first, so a later (older) copy replaces an earlier one — report the original.
  const bySha = new Map<string, NearDuplicate>();
  for (const c of candidates) {
    if (c.sha256 === self.sha256 || !isFingerprint(c.fingerprint)) continue;
    if (self.vendorId && c.vendorId === self.vendorId && c.periodKey === self.periodKey) continue;
    const r = compareFingerprints(fp, c.fingerprint);
    if (r.similar) bySha.set(c.sha256, { attachmentId: c.id, vendorName: c.vendorName ?? "a public respondent", sameVendor: !!self.vendorId && c.vendorId === self.vendorId, periodKey: c.periodKey, similarity: r.text });
  }
  const hits = [...bySha.values()];
  return hits.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

export function nearDuplicateMessage(d: NearDuplicate): string {
  const who = d.sameVendor ? "this vendor" : d.vendorName;
  return `Nearly identical to a document ${who} submitted for ${d.periodKey} (${Math.round(d.similarity * 100)}% similar).`;
}
