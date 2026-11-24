import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { exchangeCode } from "@/lib/connectors/auth";
import { audit } from "@/lib/audit";
import { manageableConnectors, connectorPagePath } from "@/lib/connectors/access";

const redirectUri = () => `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")}/api/connectors/oauth/callback`;

export async function GET(req: NextRequest) {
  const u = await currentUser();
  const raw = req.cookies.get("assay_oauth")?.value;
  const scope = u && manageableConnectors(u);
  if (!u || !raw || !scope) return NextResponse.redirect(new URL(u && scope ? `${connectorPagePath(u, "").replace(/\/$/, "")}?error=session` : "/login", req.url));
  const { id, state, verifier } = JSON.parse(raw) as { id: string; state: string; verifier: string };
  const back = (q: string) => { const r = NextResponse.redirect(new URL(`${connectorPagePath(u, id)}?${q}`, req.url)); r.cookies.delete("assay_oauth"); return r; };
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back(`error=${encodeURIComponent(`Authorization was not granted (${sp.get("error")})`)}`);
  if (sp.get("state") !== state || !sp.get("code")) return back("error=Invalid OAuth state");
  const c = await db.connector.findFirst({ where: { ...scope, id } });
  if (!c) return back("error=Connector not found");
  try {
    await exchangeCode(c, sp.get("code")!, verifier, redirectUri());
    await audit(u.orgId, u.id, "connector.oauth_connected", "Connector", c.id);
    return back("connected=1");
  } catch (e) { return back(`error=${encodeURIComponent((e as Error).message)}`); }
}
