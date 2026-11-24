import * as oidc from "openid-client";
import { db } from "./db";

const configs = new Map<string, Promise<oidc.Configuration>>();

export async function oidcConfig(orgId: string) {
  const sso = await db.ssoConfig.findUnique({ where: { orgId } });
  if (!sso) throw new Error("SSO is not configured for this organization");
  const cacheKey = `${orgId}:${sso.issuer}:${sso.clientId}`;
  if (!configs.has(cacheKey)) configs.set(cacheKey, oidc.discovery(new URL(sso.issuer), sso.clientId, sso.clientSecret));
  return { sso, config: await configs.get(cacheKey)! };
}

export const redirectUri = () => `${process.env.APP_URL ?? "http://localhost:3000"}/api/auth/sso/callback`;

/** Home-realm discovery: find the org whose SSO domains include the email's domain. */
export async function orgForEmailDomain(email: string) {
  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain) return null;
  const all = await db.ssoConfig.findMany({ include: { org: true } });
  return all.find((s) => s.emailDomains.split(",").map((d) => d.trim().toLowerCase()).includes(domain))?.org ?? null;
}

export { oidc };
