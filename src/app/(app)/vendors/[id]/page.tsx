import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, ROLE_LABELS } from "@/lib/rbac";
import { VENDOR_ROLES, type Role } from "@/lib/types";
import { PageHeader, GradeBadge, StatusBadge, Sparkline, fmtDate } from "@/components/ui";
import { inviteVendorUser, setVendorStatus } from "../actions";

type ParamRow = { name: string; raw: number | null; score: number | null; weight: number; group?: string | null };
type GroupRow = { name: string; score: number | null; weight: number; parent?: string | null };

export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const vendor = await db.vendor.findFirst({
    where: { id, orgId: user.orgId },
    include: {
      users: { orderBy: { createdAt: "asc" } },
      submissions: { orderBy: { periodEnd: "desc" }, include: { campaign: true, score: true } },
      scores: { orderBy: { periodEnd: "asc" } },
    },
  });
  if (!vendor) notFound();
  const latest = vendor.scores.at(-1);
  const manage = can(user.role, "vendors.manage");
  return (
    <>
      <PageHeader
        title={vendor.name}
        subtitle={[vendor.code, vendor.category, vendor.country].filter(Boolean).join(" · ") || "Vendor"}
        actions={<>
          <Link href={`/vendors/${vendor.id}/report`} className="btn-secondary">Scorecard report</Link>
          {manage && (
            <form action={setVendorStatus}>
              <input type="hidden" name="vendorId" value={vendor.id} />
              <input type="hidden" name="status" value={vendor.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"} />
              <button className="btn-secondary">{vendor.status === "ACTIVE" ? "Deactivate" : "Reactivate"}</button>
            </form>
          )}
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-4 lg:col-span-1">
          <h2 className="font-hand text-2xl">Current rating</h2>
          {latest ? (
            <>
              <div className="mt-3 flex items-center gap-3"><GradeBadge grade={latest.grade} score={latest.total} /><span className="text-xs text-stone-500">{latest.periodKey}</span></div>
              <div className="mt-3"><Sparkline values={vendor.scores.map((s) => s.total)} width={220} height={40} /></div>
              <div className="mt-4 space-y-1.5">
                {Object.entries(latest.groups as Record<string, GroupRow>).map(([k, g]) => (
                  <div key={k} className={`flex justify-between text-sm ${g.parent ? "pl-4 text-stone-600" : "font-medium"}`}>
                    <span>{g.name}</span><span className="tabular-nums">{g.score === null ? "—" : g.score.toFixed(0)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : <p className="mt-2 text-sm text-stone-500">No approved submissions yet.</p>}
        </section>
        <section className="card lg:col-span-2">
          <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Parameter breakdown {latest && <span className="font-normal text-stone-500">· {latest.periodKey}</span>}</h2>
          {latest ? (
            <table className="table">
              <thead><tr><th>Parameter</th><th>Raw value</th><th>Score</th><th>Weight</th></tr></thead>
              <tbody>{Object.entries(latest.parameters as Record<string, ParamRow>).map(([k, p]) => (
                <tr key={k}><td>{p.name}</td><td className="tabular-nums">{p.raw === null ? <span className="text-stone-400">no data</span> : +p.raw.toFixed(2)}</td>
                  <td className="tabular-nums">{p.score === null ? "—" : p.score.toFixed(0)}</td><td className="tabular-nums">{p.weight}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="p-4 text-sm text-stone-500">—</p>}
        </section>
      </div>

      <section className="card mt-6">
        <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Submission history</h2>
        <table className="table">
          <thead><tr><th>Survey</th><th>Period</th><th>Due</th><th>Status</th><th>Score</th></tr></thead>
          <tbody>{vendor.submissions.map((s) => (
            <tr key={s.id}><td><Link href={`/reviews/${s.id}`} className="hover:underline">{s.campaign.name}</Link></td><td>{s.periodKey}</td><td>{fmtDate(s.dueDate)}</td>
              <td><StatusBadge status={s.status} /></td><td>{s.score ? <GradeBadge grade={s.score.grade} score={s.score.total} /> : "—"}</td></tr>
          ))}{!vendor.submissions.length && <tr><td colSpan={5} className="text-stone-500">No requests yet.</td></tr>}</tbody>
        </table>
      </section>

      <section className="card mt-6">
        <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Vendor users</h2>
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last sign-in</th></tr></thead>
          <tbody>{vendor.users.map((u) => (
            <tr key={u.id}><td>{u.name}{!u.active && <span className="ml-2 text-xs text-stone-400">(inactive)</span>}</td><td>{u.email}</td><td>{ROLE_LABELS[u.role as Role]}</td><td>{fmtDate(u.lastLoginAt)}</td></tr>
          ))}</tbody>
        </table>
        {manage && (
          <form action={inviteVendorUser} className="flex flex-wrap gap-2 border-t border-line/60 p-4">
            <input type="hidden" name="vendorId" value={vendor.id} />
            <input name="name" className="input w-40" placeholder="Name" />
            <input name="email" type="email" className="input w-56" placeholder="email@vendor.com" required />
            <select name="role" className="input w-48">{VENDOR_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
            <button className="btn-primary">Invite</button>
          </form>
        )}
      </section>
    </>
  );
}
