import { NextRequest, NextResponse } from "next/server";
import { DEMO, issueToken } from "@/lib/demo-systems";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Demo OAuth2 consent screen. ?approve=1 issues a code and redirects back. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const redirect = sp.get("redirect_uri") ?? "";
  if (sp.get("client_id") !== DEMO.clientId || !/^https?:\/\//.test(redirect)) return new NextResponse("invalid client or redirect_uri", { status: 400 });
  if (sp.get("approve") === "1") {
    const u = new URL(redirect);
    u.searchParams.set("code", issueToken("code", 300));
    if (sp.get("state")) u.searchParams.set("state", sp.get("state")!);
    return NextResponse.redirect(u);
  }
  const approve = new URL(req.nextUrl); approve.searchParams.set("approve", "1");
  return new NextResponse(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Acme Quality System — authorize</title>
<body style="font-family:system-ui;background:#f4f6f8;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="background:#fff;padding:28px;border-radius:12px;max-width:380px;box-shadow:0 4px 20px #0001">
<h2 style="margin:0 0 8px">Acme Quality System</h2><p><b>Assay</b> wants read-only access to supplier quality data (<code>quality.read</code>).</p>
<p><a href="${esc(approve.toString())}" style="display:inline-block;background:#1f6feb;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Allow access</a>
&nbsp; <a href="${esc(redirect)}?error=access_denied">Deny</a></p><p style="color:#888;font-size:12px">Demo identity provider — no real account involved.</p></div>`, { headers: { "content-type": "text/html; charset=utf-8" } });
}
