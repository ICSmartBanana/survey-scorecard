import Link from "next/link";
import { revalidatePath } from "next/cache";
import crypto from "node:crypto";
import { requireVendorUser, hashPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, ROLE_LABELS } from "@/lib/rbac";
import { VENDOR_ROLES, type Role } from "@/lib/types";
import { StatusBadge, GradeBadge, fmtDate } from "@/components/ui";
import { sendEmail, templates } from "@/lib/email";
import { audit } from "@/lib/audit";
import { brandStyle, parseBranding } from "@/lib/brand";
import { BrandLogo } from "@/components/brand";

async function inviteColleague(form: FormData) {
  "use server";
  const u = await requireVendorUser("vendor.users.manage");
  const email = String(form.get("email")).trim().toLowerCase();
  const role = String(form.get("role"));
  if (!(VENDOR_ROLES as readonly string[]).includes(role)) return;
  const existing = await db.user.findUnique({ where: { orgId_email: { orgId: u.orgId, email } } });
  if (existing && existing.vendorId !== u.vendorId) return;
  if (existing) await db.user.update({ where: { id: existing.id }, data: { role, active: true } });
  else {
    const temp = crypto.randomBytes(6).toString("base64url");
    await db.user.create({ data: { orgId: u.orgId, vendorId: u.vendorId, email, name: String(form.get("name") || email.split("@")[0]), role, passwordHash: await hashPassword(temp) } });
    const t = templates.welcome({ org: `${u.org.name} (supplier portal)`, name: String(form.get("name") || email), loginUrl: `${process.env.APP_URL ?? "http://localhost:3000"}/login?org=${u.org.slug}`, tempPassword: temp });
    await sendEmail(u.orgId, email, "welcome", t.subject, t.body);
  }
  await audit(u.orgId, u.id, "vendor_user.invited", "Vendor", u.vendorId, { email, role });
  revalidatePath("/portal");
}

export default async function Portal() {
  const u = await requireVendorUser();
  const manageSystems = can(u.role, "vendor.integrations.manage");
  const [subs, team, systems] = await Promise.all([
    db.submission.findMany({ where: { vendorId: u.vendorId, orgId: u.orgId }, orderBy: { periodEnd: "desc" }, include: { campaign: true, score: true } }),
    db.user.findMany({ where: { vendorId: u.vendorId }, orderBy: { name: "asc" } }),
    manageSystems ? db.connector.findMany({ where: { orgId: u.orgId, vendorId: u.vendorId }, select: { name: true, status: true } }) : Promise.resolve([]),
  ]);
  const branding = parseBranding(u.org.branding);
  const open = subs.filter((s) => ["PENDING", "IN_PROGRESS", "CHANGES_REQUESTED"].includes(s.status));
  return (
    <div className="min-h-screen" style={brandStyle(branding)}>
      <header className="border-b border-line bg-white/60 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-4"><BrandLogo branding={branding} orgName={u.org.name} /><div><div className="text-xs font-semibold uppercase tracking-wide text-stone-500">{u.org.name} supplier portal</div><div className="font-hand text-3xl font-bold">{u.vendor?.name}</div></div></div>
          <div className="text-right text-sm"><div>{u.name} · {ROLE_LABELS[u.role as Role]}</div><form action="/api/auth/logout" method="post"><button className="text-xs text-stone-500 underline">Sign out</button></form></div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <section className="card">
          <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">To do ({open.length})</h2>
          <ul className="divide-y divide-line/60">{open.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div><div className="font-medium">{s.campaign.name}</div><div className="text-xs text-stone-500">Period {s.periodKey} · due {fmtDate(s.dueDate)}</div></div>
              <div className="flex items-center gap-2"><StatusBadge status={s.status} />{can(u.role, "vendor.fill") && <Link href={`/s/${s.accessToken}`} className="btn-primary btn-sm">Open</Link>}</div>
            </li>))}
            {!open.length && <li className="px-4 py-6 text-sm text-stone-500">You&apos;re all caught up.</li>}
          </ul>
        </section>
        {manageSystems && (
          <section className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <h2 className="font-hand text-2xl">Connected systems</h2>
              <p className="text-sm text-stone-500">{systems.length ? `${systems.filter((x) => x.status === "ACTIVE").length} active: ${systems.map((x) => x.name).join(", ")} — fill your answers from them in one click.` : "Connect your ERP or other systems to fill your answers in one click."}</p>
            </div>
            <Link href="/portal/connectors" className="btn-secondary btn-sm">Manage connected systems</Link>
          </section>
        )}
        <section className="card">
          <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">History</h2>
          <table className="table"><thead><tr><th>Survey</th><th>Period</th><th>Status</th><th>Rating</th></tr></thead>
            <tbody>{subs.filter((s) => !open.includes(s)).map((s) => (
              <tr key={s.id}><td><Link className="hover:underline" href={`/s/${s.accessToken}`}>{s.campaign.name}</Link></td><td>{s.periodKey}</td><td><StatusBadge status={s.status} /></td><td>{s.score ? <GradeBadge grade={s.score.grade} score={s.score.total} /> : "—"}</td></tr>))}
            </tbody></table>
        </section>
        <section className="card">
          <h2 className="border-b border-line/60 px-4 py-3 font-hand text-2xl">Your team</h2>
          <ul className="divide-y divide-line/60 text-sm">{team.map((t) => <li key={t.id} className="flex justify-between px-4 py-2"><span>{t.name} <span className="text-stone-500">{t.email}</span></span><span>{ROLE_LABELS[t.role as Role]}</span></li>)}</ul>
          {can(u.role, "vendor.users.manage") && (
            <form action={inviteColleague} className="flex flex-wrap gap-2 border-t border-line/60 p-4">
              <input name="name" className="input w-40" placeholder="Name" />
              <input name="email" type="email" className="input w-56" placeholder="colleague@company.com" required />
              <select name="role" className="input w-48">{VENDOR_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
              <button className="btn-secondary">Invite colleague</button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
