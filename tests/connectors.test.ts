import { describe, it, expect } from "vitest";
import { interpolate, interpolateDeep, getPath, type SyncContext } from "@/lib/connectors/template";
import { isPrivate, assertPublicUrl } from "@/lib/connectors/ssrf";
import { encryptJson, decryptJson, mask } from "@/lib/connectors/crypto";
import { issueToken, verifyToken, qmsQuality, vmsScorecard } from "@/lib/demo-systems";

const ctx: SyncContext = { vendor: { name: "Northwind & Co", code: "NW-102", id: "v1" }, period: { key: "2026-Q3", start: "2026-07-01", end: "2026-09-30" }, org: { name: "Acme" } };

describe("connector building blocks", () => {
  it("interpolates placeholders (URL-encoded in paths) and walks JSON paths safely", () => {
    expect(interpolate("/s/{{vendor.code}}?from={{period.start}}", ctx, true)).toBe("/s/NW-102?from=2026-07-01");
    expect(interpolate("{{vendor.name}}", ctx, true)).toBe("Northwind%20%26%20Co");
    expect(interpolateDeep({ a: ["{{period.key}}"] }, ctx)).toEqual({ a: ["2026-Q3"] });
    const o = { parts: { accepted: 5, list: [{ x: 1 }] } };
    expect(getPath(o, "parts.accepted")).toBe(5);
    expect(getPath(o, "$.parts.list[0].x")).toBe(1);
    expect(getPath(o, "parts.constructor")).toBeUndefined();
  });
  it("blocks private network targets", async () => {
    for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "192.168.0.10", "172.20.1.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) expect(isPrivate(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "2606:4700::1111"]) expect(isPrivate(ip), ip).toBe(false);
    await expect(assertPublicUrl("https://169.254.169.254/latest/meta-data")).rejects.toThrow(/private/);
    await expect(assertPublicUrl("http://example.com")).rejects.toThrow(/https/);
    await expect(assertPublicUrl("https://user:pw@example.com")).rejects.toThrow(/credentials/);
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow();
  });
  it("encrypts secrets with authentication", () => {
    const s = encryptJson({ apiKey: "sk_live_123456" });
    expect(s).not.toContain("sk_live");
    expect(decryptJson(s)).toEqual({ apiKey: "sk_live_123456" });
    const tampered = s.slice(0, -2) + (s.endsWith("A") ? "BB" : "AA");
    expect(() => decryptJson(tampered)).toThrow();
    expect(mask("abcdefgh")).toBe("••••••efgh");
  });
  it("demo systems: signed expiring tokens and deterministic data", () => {
    const t = issueToken("access", 60);
    expect(verifyToken(t, "access")).toBe("");
    expect(verifyToken(t, "refresh")).toBeNull();
    expect(verifyToken(t.slice(0, -1) + "x", "access")).toBeNull();
    const a = qmsQuality("NW-102", "2026-07-01", "2026-09-30");
    expect(a).toEqual(qmsQuality("NW-102", "2026-07-01", "2026-09-30"));
    expect(a.parts.accepted + a.parts.rejected).toBe(a.parts.delivered);
    expect(vmsScorecard("ZP-221").risk_tier).toBe("high");
  });
});
