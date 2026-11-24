/**
 * Built-in demo "external systems" so connectors can be tried end-to-end without a real QMS/VMS:
 *  - Acme Quality System (REST, API key or OAuth2)   /api/demo/qms/...
 *  - Acme Vendor Management (MCP server)             /api/demo/mcp
 *  - Procurement Assistant (A2A agent)               /api/demo/agent
 * Data is deterministic per supplier code + period, so results are stable and testable.
 */
import crypto from "node:crypto";

export const DEMO = { apiKey: "demo-qms-key", clientId: "demo-client", clientSecret: "demo-secret", mcpToken: "demo-vms-token" };
export const DEMO_SUPPLIERS: Record<string, string> = { "NW-102": "Northwind Castings", "ZP-221": "Zenith Plastics", "KL-310": "Kaveri Logistics", "BP-415": "Bluepeak Electronics" };

function rng(seed: string) {
  let h = crypto.createHash("sha256").update(seed).digest().readUInt32BE(0);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}
const quality: Record<string, number> = { "NW-102": 0.985, "ZP-221": 0.93, "KL-310": 0.996, "BP-415": 0.975 };

export function qmsQuality(code: string, from: string, to: string) {
  const r = rng(`${code}|${from}|${to}`);
  const contracted = Math.round((8000 + r() * 12000) / 10) * 10;
  const delivered = Math.round(contracted * (0.88 + r() * 0.12));
  const acceptRate = Math.min(0.999, (quality[code] ?? 0.95) + (r() - 0.5) * 0.02);
  const accepted = Math.round(delivered * acceptRate);
  return {
    supplier: { code, name: DEMO_SUPPLIERS[code] ?? "Unknown supplier" }, period: { from, to },
    parts: { contracted, delivered, inspected: delivered, accepted, rejected: delivered - accepted },
    ppm: Math.round(((delivered - accepted) / delivered) * 1e6),
    on_time_delivery_pct: +(88 + r() * 11).toFixed(1),
    ppap: { status: acceptRate > 0.97 ? "approved" : acceptRate > 0.94 ? "interim" : "rejected", last_submission: to },
    ncr_count: Math.round((1 - acceptRate) * 400),
  };
}

export function vmsScorecard(code: string, from?: string, to?: string) {
  const r = rng(`vms|${code}|${from ?? ""}|${to ?? ""}`);
  return {
    supplier_code: code, supplier_name: DEMO_SUPPLIERS[code] ?? "Unknown supplier",
    audit_score: Math.round((quality[code] ?? 0.95) * 100 - 10 + r() * 12), last_audit_date: to ?? "2026-09-15",
    open_capa: Math.max(0, Math.round((1 - (quality[code] ?? 0.95)) * 80 + r() * 2 - 1)),
    contract_value_usd: Math.round(200000 + r() * 1800000), payment_terms_days: [30, 45, 60][Math.floor(r() * 3)],
    risk_tier: (quality[code] ?? 0.95) > 0.98 ? "low" : (quality[code] ?? 0.95) > 0.95 ? "medium" : "high",
  };
}

export function agentRating(code: string) {
  const r = rng(`agent|${code}`);
  return { responsiveness: +(2.8 + r() * 2.1).toFixed(1), communication: +(3 + r() * 2).toFixed(1), note: (quality[code] ?? 0.95) > 0.97 ? "Proactive, flags issues early." : "Slow on corrective-action follow-ups this quarter." };
}

// Signed, expiring demo access tokens (no state needed on serverless).
const SIGN = () => process.env.CRON_SECRET ?? "demo";
export function issueToken(kind: "access" | "refresh" | "code", ttlSec: number, extra = "") {
  const payload = `${kind}.${Date.now() + ttlSec * 1000}.${extra}`;
  return `${Buffer.from(payload).toString("base64url")}.${crypto.createHmac("sha256", SIGN()).update(payload).digest("base64url")}`;
}
export function verifyToken(t: string | null | undefined, kind: "access" | "refresh" | "code"): string | null {
  if (!t) return null;
  const [p, sig] = t.split(".");
  if (!p || !sig) return null;
  const payload = Buffer.from(p, "base64url").toString();
  const want = crypto.createHmac("sha256", SIGN()).update(payload).digest("base64url");
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  const [k, exp, extra] = payload.split(".");
  return k === kind && Number(exp) > Date.now() ? extra ?? "" : null;
}

export function qmsAuthorized(req: { headers: Headers }) {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "");
  return req.headers.get("x-api-key") === DEMO.apiKey || verifyToken(bearer, "access") !== null;
}
