import { describe, it, expect } from "vitest";
import { appName, normalizeSlug, publicSignupEnabled } from "@/lib/instance";

describe("instance settings", () => {
  it("public signup defaults on and is turned off by ALLOW_PUBLIC_SIGNUP=0", () => {
    expect(publicSignupEnabled({})).toBe(true);
    expect(publicSignupEnabled({ ALLOW_PUBLIC_SIGNUP: "1" })).toBe(true);
    expect(publicSignupEnabled({ ALLOW_PUBLIC_SIGNUP: "0" })).toBe(false);
    expect(publicSignupEnabled({ ALLOW_PUBLIC_SIGNUP: " false " })).toBe(false);
    expect(publicSignupEnabled({ ALLOW_PUBLIC_SIGNUP: "off" })).toBe(false);
  });

  it("app name falls back to Assay", () => {
    expect(appName({})).toBe("Assay");
    expect(appName({ APP_NAME: "  " })).toBe("Assay");
    expect(appName({ APP_NAME: "Acme Supplier Hub" })).toBe("Acme Supplier Hub");
  });

  it("normalises organization IDs", () => {
    expect(normalizeSlug("  Acme Manufacturing! ")).toBe("acme-manufacturing");
    expect(normalizeSlug("a--b__c")).toBe("a-b-c");
  });
});
