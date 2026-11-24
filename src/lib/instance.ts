import { cleanText } from "./brand";
/** Instance-level settings for self-hosted installs (env-driven; defaults match the hosted service). */

/** ALLOW_PUBLIC_SIGNUP=0 turns off self-service organization sign-up (single-tenant installs). Default on. */
export function publicSignupEnabled(env: Record<string, string | undefined> = process.env) {
  const v = env.ALLOW_PUBLIC_SIGNUP?.trim().toLowerCase();
  return !(v === "0" || v === "false" || v === "no" || v === "off");
}

/** Product name shown on the public pages (APP_NAME, default "Assay"). Per-org branding is separate. */
export function appName(env: Record<string, string | undefined> = process.env) {
  // Same sanitising as src/lib/brand.ts appName(), which reads process.env.
  return cleanText(env.APP_NAME, 60) || "Assay";
}

/** Normalises an organization ID (slug) the same way everywhere. */
export function normalizeSlug(raw: string) {
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}
