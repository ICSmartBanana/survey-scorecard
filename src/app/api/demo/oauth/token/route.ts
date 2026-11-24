import { NextRequest, NextResponse } from "next/server";
import { DEMO, issueToken, verifyToken } from "@/lib/demo-systems";

/** Demo OAuth2 token endpoint: client_credentials, authorization_code, refresh_token. */
export async function POST(req: NextRequest) {
  const f = new URLSearchParams(await req.text());
  const basic = req.headers.get("authorization")?.startsWith("Basic ") ? Buffer.from(req.headers.get("authorization")!.slice(6), "base64").toString().split(":") : [];
  const clientId = f.get("client_id") || basic[0], secret = f.get("client_secret") || basic[1];
  if (clientId !== DEMO.clientId || secret !== DEMO.clientSecret) return NextResponse.json({ error: "invalid_client" }, { status: 401 });
  const grant = f.get("grant_type");
  if (grant === "authorization_code" && verifyToken(f.get("code"), "code") === null) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  if (grant === "refresh_token" && verifyToken(f.get("refresh_token"), "refresh") === null) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  if (!["client_credentials", "authorization_code", "refresh_token"].includes(grant ?? "")) return NextResponse.json({ error: "unsupported_grant_type" }, { status: 400 });
  return NextResponse.json({ access_token: issueToken("access", 3600), token_type: "Bearer", expires_in: 3600, ...(grant !== "client_credentials" ? { refresh_token: issueToken("refresh", 30 * 86400) } : {}), scope: "quality.read" });
}
