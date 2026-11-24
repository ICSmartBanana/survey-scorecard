import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ConnectorDetail } from "@/components/connector-detail";
import { updateConnector, deleteConnector, addEndpoint, deleteEndpoint, testConnector } from "../actions";

export default async function ConnectorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ connected?: string; error?: string }> }) {
  const u = await requireUser("integrations.manage");
  const sp = await searchParams;
  const c = await db.connector.findFirst({ where: { id: (await params).id, orgId: u.orgId }, include: { vendor: true, endpoints: true, runs: { orderBy: { startedAt: "desc" }, take: 8, include: { submission: { include: { vendor: true } } } } } });
  if (!c) notFound();
  const fields = await db.fieldDefinition.findMany({ where: { orgId: u.orgId }, select: { key: true, label: true }, orderBy: { label: "asc" } });
  return (
    <ConnectorDetail c={c} flash={sp}
      actions={{ test: testConnector, update: updateConnector, remove: deleteConnector, addEndpoint, deleteEndpoint }}
      subtitleExtra={c.vendor ? <> · {c.vendor.name}&apos;s system (fills only {c.vendor.name}&apos;s own answers)</> : null}
      fieldHint={<>Field keys: {fields.slice(0, 14).map((f) => f.key).join(", ")}… or any question key.</>} />
  );
}
