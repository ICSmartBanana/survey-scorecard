import { NextRequest, NextResponse } from "next/server";
import { agentRating, DEMO_SUPPLIERS } from "@/lib/demo-systems";

/** Demo A2A agent: "Procurement Assistant". GET = agent card; POST = JSON-RPC message/send. */
export async function GET(req: NextRequest) {
  return NextResponse.json({
    name: "Procurement Assistant", description: "Knows how buyers rate each supplier's responsiveness and communication.",
    url: new URL("/api/demo/agent", req.url).toString(), version: "1.0.0", protocolVersion: "0.3.0",
    capabilities: { streaming: false }, defaultInputModes: ["text"], defaultOutputModes: ["text"],
    skills: [{ id: "supplier-ratings", name: "Supplier ratings", description: "Buyer ratings of supplier responsiveness (1-5)", tags: ["procurement"] }],
  });
}

export async function POST(req: NextRequest) {
  const m = (await req.json()) as { id: unknown; method: string; params?: { message?: { parts?: { kind: string; text?: string; data?: { vendor?: { code?: string; name?: string } } }[] } } };
  if (m.method !== "message/send") return NextResponse.json({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
  const parts = m.params?.message?.parts ?? [];
  const text = parts.filter((p) => p.kind === "text").map((p) => p.text).join(" ");
  const dataCode = parts.find((p) => p.kind === "data")?.data?.vendor?.code;
  const code = text.match(/\b[A-Z]{2}-\d{3}\b/)?.[0] ?? dataCode ?? Object.entries(DEMO_SUPPLIERS).find(([, n]) => text.toLowerCase().includes(n.toLowerCase().split(" ")[0]))?.[0];
  const answer = code && DEMO_SUPPLIERS[code]
    ? (() => { const r = agentRating(code); return `${r.responsiveness} — buyers rate ${DEMO_SUPPLIERS[code]} (${code}) ${r.responsiveness}/5 for responsiveness and ${r.communication}/5 for communication. ${r.note}`; })()
    : "I can rate suppliers if you tell me their code (e.g. NW-102) or name.";
  return NextResponse.json({ jsonrpc: "2.0", id: m.id, result: { kind: "message", role: "agent", messageId: crypto.randomUUID(), parts: [{ kind: "text", text: answer }] } });
}
