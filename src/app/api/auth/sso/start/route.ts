import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { oidc, oidcConfig, orgForEmailDomain, redirectUri } from "@/lib/sso";

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("org");
  const email = req.nextUrl.searchParams.get("email") ?? "";
  const org = slug ? await db.organization.findUnique({ where: { slug } }) : await orgForEmailDomain(email);
  if (!org) return NextResponse.redirect(new URL("/login?error=sso_not_found", req.url));
  try {
    const { config } = await oidcConfig(org.id);
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: redirectUri(), scope: "openid email profile", state,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: "S256",
      ...(email ? { login_hint: email } : {}),
    });
    const res = NextResponse.redirect(url);
    res.cookies.set("assay_sso", JSON.stringify({ orgId: org.id, verifier, state }), { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/", secure: process.env.NODE_ENV === "production" });
    return res;
  } catch (e) {
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent((e as Error).message)}`, req.url));
  }
}
