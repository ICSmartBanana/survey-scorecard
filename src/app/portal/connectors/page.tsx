import Link from "next/link";
import { requireVendorUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEMO_SUPPLIERS } from "@/lib/demo-systems";
import { vendorFillableFields } from "@/lib/connectors/vendor-fields";
import { fmtDate } from "@/components/ui";
import { PortalShell } from "@/components/portal-shell";
import { NewVendorConnectorForm } from "./new-form";
import { setupDemoErp } from "./actions";

const KIND: Record<string, string> = { REST: "REST API", MCP: "MCP server", AGENT: "AI agent" };

export default async function VendorConnectorsPage() {
  const u = await requireVendorUser("vendor.integrations.manage");
  const [connectors, fields] = await Promise.all([
    db.connector.findMany({ where: { orgId: u.orgId, vendorId: u.vendorId }, orderBy: { createdAt: "asc" }, include: { _count: { select: { endpoints: true, runs: true } } } }),
    vendorFillableFields(u.orgId, u.vendorId),
  ]);
  const demo = !!(u.vendor?.code && DEMO_SUPPLIERS[u.vendor.code]);
  return (
    <PortalShell u={u}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-4xl">Connected systems</h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">Connect your own systems (ERP, QMS, MCP servers, agents) so your answers to {u.org.name}&apos;s surveys can be filled in one click. They only ever fill <b>your</b> answers — you can review and change every value before you submit. Credentials are encrypted and used read-only.</p>
        </div>
        {demo && <form action={setupDemoErp}><button className="btn-secondary">Add demo ERP</button></form>}
      </div>
      <div className="mb-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {connectors.map((c) => {
          const t = c.lastTestResult as { ok?: boolean; summary?: string } | null;
          return (
            <Link key={c.id} href={`/portal/connectors/${c.id}`} className="card block p-4 hover:border-brand-500">
              <div className="flex items-start justify-between gap-2"><div className="font-semibold">{c.name}</div><span className="badge bg-lavender text-violet-800">{KIND[c.kind]}</span></div>
              <div className="mt-1 truncate font-mono text-xs text-stone-500">{c.baseUrl}</div>
              <div className="mt-2 text-xs text-stone-500">{c.authType.replace("_", " ").toLowerCase()} · {c.kind === "REST" ? `${c._count.endpoints} endpoints · ` : ""}{c._count.runs} syncs{c.status !== "ACTIVE" ? ` · ${c.status.toLowerCase()}` : ""}</div>
              {t && <div className={`mt-2 text-xs ${t.ok ? "text-emerald-700" : "text-red-700"}`}>{t.ok ? "✓" : "✕"} {t.summary?.slice(0, 90)} · {fmtDate(c.lastTestedAt)}</div>}
            </Link>
          );
        })}
        {!connectors.length && <div className="card p-6 text-sm text-stone-500 md:col-span-3">No systems connected yet.{demo ? " Try the demo ERP, or connect your own below." : " Connect your first system below."}</div>}
      </div>
      {fields.length > 0 && (
        <section className="card mb-6 p-4 text-sm">
          <h2 className="text-2xl">What your systems can fill</h2>
          <p className="mb-2 text-xs text-stone-500">Map your data to these field keys (endpoint mappings or fixed MCP/agent mappings). Anything unmapped can be found by the AI data agent.</p>
          <ul className="flex flex-wrap gap-2">{fields.map((f) => <li key={f.field} className="badge bg-sky/60 text-sky-800"><code>{f.field}</code>&nbsp;· {f.label}</li>)}</ul>
        </section>
      )}
      <NewVendorConnectorForm />
    </PortalShell>
  );
}
