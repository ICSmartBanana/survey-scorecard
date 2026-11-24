import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";

export default async function AuditPage() {
  const u = await requireUser("audit.view");
  const logs = await db.auditLog.findMany({ where: { orgId: u.orgId }, orderBy: { createdAt: "desc" }, take: 300 });
  const users = await db.user.findMany({ where: { orgId: u.orgId }, select: { id: true, name: true } });
  const name = (id: string | null) => (id ? users.find((x) => x.id === id)?.name ?? "deleted user" : "system");
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every sign-in, configuration change, submission and review decision." />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>{logs.map((l) => (
            <tr key={l.id}><td className="whitespace-nowrap text-xs">{l.createdAt.toISOString().slice(0, 19).replace("T", " ")}</td><td>{name(l.actorId)}</td><td><code className="text-xs">{l.action}</code></td>
              <td className="max-w-md truncate text-xs text-stone-500">{l.entity}{l.entityId ? ` ${l.entityId.slice(0, 10)}` : ""} {l.data ? JSON.stringify(l.data) : ""}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}
