import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import { buildBody, parseEvents, sign, verifySignature } from "@/lib/webhooks";
import { brandCssVars, emailFooter, fromHeader, normalizeHex, parseBranding, safeLogoUrl, appName } from "@/lib/brand";

describe("webhook signing", () => {
  it("signs the raw body with HMAC-SHA256", () => {
    const body = buildBody("submission.submitted", { id: "x" }, new Date("2026-01-01T00:00:00Z"));
    expect(JSON.parse(body)).toEqual({ event: "submission.submitted", occurredAt: "2026-01-01T00:00:00.000Z", data: { id: "x" } });
    const expected = "sha256=" + crypto.createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(sign("s3cret", body)).toBe(expected);
    expect(sign("s3cret", body)).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(verifySignature("s3cret", body, expected)).toBe(true);
    expect(verifySignature("other", body, expected)).toBe(false);
    expect(verifySignature("s3cret", body + " ", expected)).toBe(false);
    expect(verifySignature("s3cret", body, null)).toBe(false);
  });
  it("keeps only known events", () => {
    expect(parseEvents(["score.updated", "nope", 3])).toEqual(["score.updated"]);
    expect(parseEvents("score.updated")).toEqual([]);
  });
});

describe("branding", () => {
  it("validates colors, logo URLs and names", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex("#123456; background:url(x)")).toBeNull();
    expect(safeLogoUrl("javascript:alert(1)")).toBeNull();
    expect(safeLogoUrl("https://cdn.example.com/l.png")).toBe("https://cdn.example.com/l.png");
    expect(safeLogoUrl("//evil.example/x.png")).toBeNull();
    const b = parseBranding({ primaryColor: "#112233", accentColor: "nope", appName: 'Acme "Hub"\r\nBcc: x', logoUrl: "data:image/png;base64,xx" });
    expect(b).toEqual({ primaryColor: "#112233", appName: "Acme Hub Bcc: x" });
    expect(parseBranding(null)).toEqual({});
  });
  it("derives brand CSS variables", () => {
    expect(brandCssVars({})).toEqual({});
    const v = brandCssVars({ primaryColor: "#336699", accentColor: "#ff8800" });
    expect(v["--color-brand-600"]).toBe("#336699");
    expect(v["--color-brand-500"]).toBe("#ff8800");
    expect(Object.values(v).every((x) => /^#[0-9a-f]{6}$/.test(x))).toBe(true);
  });
  it("builds email from-header and footer", () => {
    expect(fromHeader("Assay <no-reply@assay.local>", "Acme Supplier Team")).toBe('"Acme Supplier Team" <no-reply@assay.local>');
    expect(fromHeader("no-reply@x.io", 'Bad"\nName')).toBe('"Bad Name" <no-reply@x.io>');
    expect(appName()).toBe(process.env.APP_NAME || "Assay");
    expect(emailFooter("Acme", { appName: "Acme Hub" })).toContain("Sent by Acme via Acme Hub");
  });
});
