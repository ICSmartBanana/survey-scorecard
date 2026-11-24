import { NextRequest, NextResponse } from "next/server";
import { DEMO, DEMO_SUPPLIERS, vmsScorecard } from "@/lib/demo-systems";

/** Demo MCP server (Streamable HTTP, JSON responses): "Acme Vendor Management". Requires Bearer demo-vms-token. */
const TOOLS = [
  { name: "list_suppliers", description: "List suppliers with their codes.", inputSchema: { type: "object", properties: {} } },
  { name: "get_supplier_scorecard", description: "Supplier scorecard: audit score, open corrective actions (CAPA), contract value, payment terms, risk tier.", inputSchema: { type: "object", properties: { supplier_code: { type: "string" }, from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" } }, required: ["supplier_code"] } },
];
const ok = (id: unknown, result: unknown, headers?: Record<string, string>) => NextResponse.json({ jsonrpc: "2.0", id, result }, { headers });
const err = (id: unknown, code: number, message: string) => NextResponse.json({ jsonrpc: "2.0", id, error: { code, message } });

export async function POST(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${DEMO.mcpToken}`) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "www-authenticate": "Bearer" } });
  const msg = (await req.json()) as { id?: unknown; method: string; params?: { name?: string; arguments?: Record<string, string> } };
  if (msg.id === undefined) return new NextResponse(null, { status: 202 }); // notification
  switch (msg.method) {
    case "initialize": return ok(msg.id, { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "acme-vendor-management", version: "1.0.0" } }, { "mcp-session-id": crypto.randomUUID() });
    case "ping": return ok(msg.id, {});
    case "tools/list": return ok(msg.id, { tools: TOOLS });
    case "tools/call": {
      const a = msg.params?.arguments ?? {};
      if (msg.params?.name === "list_suppliers") { const d = Object.entries(DEMO_SUPPLIERS).map(([code, name]) => ({ code, name })); return ok(msg.id, { content: [{ type: "text", text: JSON.stringify(d) }], structuredContent: { suppliers: d } }); }
      if (msg.params?.name === "get_supplier_scorecard") {
        if (!a.supplier_code || !DEMO_SUPPLIERS[a.supplier_code]) return ok(msg.id, { isError: true, content: [{ type: "text", text: `Unknown supplier_code ${a.supplier_code}` }] });
        const d = vmsScorecard(a.supplier_code, a.from, a.to);
        return ok(msg.id, { content: [{ type: "text", text: JSON.stringify(d) }], structuredContent: d });
      }
      return err(msg.id, -32602, `Unknown tool ${msg.params?.name}`);
    }
    default: return err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
export async function GET() { return new NextResponse("Use POST (MCP Streamable HTTP)", { status: 405 }); }
export async function DELETE() { return new NextResponse(null, { status: 204 }); }
