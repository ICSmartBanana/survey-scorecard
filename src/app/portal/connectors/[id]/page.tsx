import { notFound } from "next/navigation";
import { requireVendorUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { vendorFillableFields } from "@/lib/connectors/vendor-fields";
import { ConnectorDetail } from "@/components/connector-detail";
import { PortalShell } from "@/components/portal-shell";
import { updateVendorConnector, deleteVendorConnector, addVendorEndpoint, deleteVendorEndpoint, testVendorConnector } from "../actions";

export default async function VendorConnectorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ connected?: string; error?: string }> }) {
  const u = await requireVendorUser("vendor.integrations.manage");
  const sp = await searchParams;
  const c = await db.connector.findFirst({ where: { id: (await params).id, orgId: u.orgId, vendorId: u.vendorId }, include: { endpoints: true, runs: { orderBy: { startedAt: "desc" }, take: 8, include: { submission: { include: { vendor: true } } } } } });
  if (!c) notFound();
  const fields = await vendorFillableFields(u.orgId, u.vendorId);
  return (
    <PortalShell u={u}>
      <ConnectorDetail c={c} flash={sp}
        actions={{ test: testVendorConnector, update: updateVendorConnector, remove: deleteVendorConnector, addEndpoint: addVendorEndpoint, deleteEndpoint: deleteVendorEndpoint }}
        fieldHint={fields.length ? <>Fields your systems can fill: {fields.map((f) => f.field).join(", ")}</> : "Map JSON paths to the field keys of your survey questions."} />
    </PortalShell>
  );
}
