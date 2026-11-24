import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { oidc, oidcConfig, redirectUri } from "@/lib/sso";

export async function GET(req: NextRequest) {
  const raw = req.cookies.get("assay_sso")?.value;
  if (!raw) return NextResponse.redirect(new URL("/login?error=sso_expired", req.url));
  const { orgId, verifier, state } = JSON.parse(raw) as { orgId: string; verifier: string; state: string };
  try {
    const { sso, config } = await oidcConfig(orgId);
    const current = new URL(req.nextUrl.pathname + req.nextUrl.search, redirectUri());
    const tokens = await oidc.authorizationCodeGrant(config, current, { pkceCodeVerifier: verifier, expectedState: state });
    const claims = tokens.claims();
    const email = String(claims?.email ?? "").toLowerCase();
    if (!email) throw new Error("Identity provider did not return an email claim");
    let user = await db.user.findUnique({ where: { orgId_email: { orgId, email } } });
    if (!user) {
      if (!sso.jitProvision) throw new Error("Your account has not been provisioned in this organization");
      user = await db.user.create({ data: { orgId, email, name: String(claims?.name ?? email.split("@")[0]), role: sso.defaultRole, externalId: String(claims?.sub ?? "") } });
      await audit(orgId, user.id, "user.jit_provisioned", "User", user.id, { via: "sso" });
    }
    if (!user.active) throw new Error("Your account is deactivated");
    await createSession(user.id);
    await audit(orgId, user.id, "auth.sso_login", "User", user.id);
    const res = NextResponse.redirect(new URL(user.vendorId ? "/portal" : "/dashboard", req.url));
    res.cookies.delete("assay_sso");
    return res;
  } catch (e) {
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent((e as Error).message)}`, req.url));
  }
}
