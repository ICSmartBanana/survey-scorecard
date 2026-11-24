/**
 * White-labelling: product name (APP_NAME env, default "Assay") and per-organization branding
 * (Organization.branding JSON). Everything here is pure and validates its input, so branding values
 * can be rendered into styles and email headers safely.
 */
import type { CSSProperties } from "react";

export interface Branding {
  logoUrl?: string;
  primaryColor?: string;  // #rrggbb
  accentColor?: string;   // #rrggbb
  appName?: string;       // display name shown to vendors / in emails
  emailFromName?: string; // sender name on outgoing email
}

/** Product name for this install (self-hosters can white-label with APP_NAME). */
export function appName(): string {
  return cleanText(process.env.APP_NAME, 60) || "Assay";
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#ABC" / "#aabbcc" -> "#aabbcc"; anything else -> null. */
export function normalizeHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!HEX.test(s)) return null;
  const h = s.slice(1).toLowerCase();
  return "#" + (h.length === 3 ? h.split("").map((c) => c + c).join("") : h);
}

/** Strip control characters and characters that could break an email header / markup; collapse whitespace. */
export function cleanText(v: unknown, max = 80): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f"<>\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Only absolute http(s) URLs (or same-site paths) are accepted for logos. */
export function safeLogoUrl(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim() || v.length > 2000) return null;
  const s = v.trim();
  if (/^\/[^/\\]/.test(s)) return s;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch { return null; }
}

/** Parse untrusted Organization.branding JSON into a clean Branding (invalid values dropped). */
export function parseBranding(raw: unknown): Branding {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const b: Branding = {};
  const logo = safeLogoUrl(r.logoUrl); if (logo) b.logoUrl = logo;
  const p = normalizeHex(r.primaryColor); if (p) b.primaryColor = p;
  const a = normalizeHex(r.accentColor); if (a) b.accentColor = a;
  const n = cleanText(r.appName, 60); if (n) b.appName = n;
  const f = cleanText(r.emailFromName, 60); if (f) b.emailFromName = f;
  return b;
}

/** Name shown to vendors and in emails: org's brand name, else the install's product name. */
export const displayName = (b: Branding) => b.appName || appName();

type RGB = [number, number, number];
const toRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const toHex = (c: RGB) => "#" + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
/** Mix `hex` towards `target` by t (0..1). */
export function mix(hex: string, target: string, t: number): string {
  const a = toRgb(hex), b = toRgb(target);
  return toHex([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as RGB);
}

/**
 * CSS custom properties that override the theme's --color-brand-* scale. Primary drives buttons/text (600/700),
 * accent (or a lighter primary) drives highlights (500), tints come from the primary.
 */
export function brandCssVars(b: Branding): Record<string, string> {
  const p = normalizeHex(b.primaryColor);
  const a = normalizeHex(b.accentColor);
  if (!p && !a) return {};
  const vars: Record<string, string> = {};
  if (p) {
    vars["--color-brand-600"] = p;
    vars["--color-brand-700"] = mix(p, "#000000", 0.2);
    vars["--color-brand-100"] = mix(p, "#ffffff", 0.82);
    vars["--color-brand-50"] = mix(p, "#ffffff", 0.92);
    vars["--color-brand-500"] = mix(p, "#ffffff", 0.25);
  }
  if (a) vars["--color-brand-500"] = a;
  return vars;
}

export const brandStyle = (b: Branding) => brandCssVars(b) as CSSProperties;

/** `"Name" <addr>` using the address from a From header like `Assay <no-reply@x>` or `no-reply@x`. */
export function fromHeader(baseFrom: string, name: string): string {
  const addr = baseFrom.match(/<([^>]+)>/)?.[1]?.trim() ?? baseFrom.trim();
  const n = cleanText(name, 60);
  return n ? `"${n}" <${addr}>` : baseFrom;
}

/** Plain-text email footer. */
export function emailFooter(orgName: string, b: Branding): string {
  const product = displayName(b);
  const org = cleanText(orgName, 80);
  return org && org !== product ? `—\nSent by ${org} via ${product}` : `—\nSent via ${product}`;
}
