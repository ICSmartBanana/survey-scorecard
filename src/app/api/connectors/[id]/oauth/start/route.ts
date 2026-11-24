import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { manageableConnectors, connectorPagePath } from "@/lib/connectors/access";
import { pkce, type ConnectorConfig } from "@/lib/connectors/auth";
import { assertPublicUrl } from "@/lib/connectors/ssrf";

const redirectUri = () => `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")}/api/connectors/oauth/callback`;

/** Starts the OAuth2 authorization-code (+PKCE) handshake with an external system. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  const scope = u && manageableConnectors(u);
  if (!u || !scope) return NextResponse.redirect(new URL("/login", req.url));
  const id = (await ctx.params).id;
  const c = await db.connector.findFirst({ where: { ...scope, id } });
  const cfg = (c?.config ?? {}) as ConnectorConfig;
  if (!c || !cfg.authorizeUrl || !cfg.clientId) return NextResponse.redirect(new URL(`${connectorPagePath(u, c?.id ?? "")}?error=Missing authorize URL or client ID`, req.url));
  const url = await assertPublicUrl(cfg.authorizeUrl);
  const p = pkce();
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("state", p.state);
  url.searchParams.set("code_challenge", p.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (cfg.scopes) url.searchParams.set("scope", cfg.scopes);
  const res = NextResponse.redirect(url);
  res.cookies.set("assay_oauth", JSON.stringify({ id: c.id, state: p.state, verifier: p.verifier }), { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/", secure: process.env.NODE_ENV === "production" });
  return res;
}
