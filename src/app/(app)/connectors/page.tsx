import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, fmtDate } from "@/components/ui";
import { NewConnectorForm } from "./new-form";
import { setupDemoConnectors } from "./actions";

const KIND: Record<string, string> = { REST: "REST API", MCP: "MCP server", AGENT: "AI agent" };

export default async function ConnectorsPage() {
  const u = await requireUser("integrations.manage");
  const connectors = await db.connector.findMany({ where: { orgId: u.orgId }, orderBy: { createdAt: "asc" }, include: { vendor: true, _count: { select: { endpoints: true, runs: true } } } });
  return (
    <>
      <PageHeader title="Connected systems" subtitle="Connect any number of APIs, MCP servers and AI agents. Questions marked “answered by our systems” are filled automatically by the data agent — with the source recorded for every value."
        actions={<form action={setupDemoConnectors}><button className="btn-secondary">Add demo systems (QMS · MCP · agent)</button></form>} />
      <div className="mb-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {connectors.map((c) => {
          const t = c.lastTestResult as { ok?: boolean; summary?: string } | null;
          return (
            <Link key={c.id} href={`/connectors/${c.id}`} className="card block p-4 hover:border-brand-500">
              <div className="flex items-start justify-between gap-2"><div className="font-semibold">{c.name}</div><span className="badge bg-lavender text-violet-800">{KIND[c.kind]}</span></div>
              <div className="mt-1 truncate font-mono text-xs text-stone-500">{c.baseUrl}</div>
              <div className="mt-2 text-xs text-stone-500">{c.authType.replace("_", " ").toLowerCase()} · {c.kind === "REST" ? `${c._count.endpoints} endpoints · ` : ""}{c._count.runs} syncs{c.vendor ? ` · ${c.vendor.name}'s system` : ""}</div>
              {t && <div className={`mt-2 text-xs ${t.ok ? "text-emerald-700" : "text-red-700"}`}>{t.ok ? "✓" : "✕"} {t.summary?.slice(0, 90)} · {fmtDate(c.lastTestedAt)}</div>}
            </Link>
          );
        })}
        {!connectors.length && <div className="card p-6 text-sm text-stone-500 md:col-span-3">No systems connected yet. Try the demo systems, or connect your own below.</div>}
      </div>
      <NewConnectorForm />
    </>
  );
}
