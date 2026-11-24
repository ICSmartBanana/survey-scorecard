import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/rbac";
import { INTERNAL_ROLES, type Role } from "@/lib/types";
import { PageHeader, fmtDate } from "@/components/ui";
import { saveSso, revokeScimToken, saveRetention } from "./actions";
import { ScimTokenForm } from "./scim-token";

export default async function SettingsPage() {
  const u = await requireUser("sso.manage");
  const [sso, tokens] = await Promise.all([db.ssoConfig.findUnique({ where: { orgId: u.orgId } }), db.scimToken.findMany({ where: { orgId: u.orgId } })]);
  const app = process.env.APP_URL ?? "http://localhost:3000";
  return (
    <>
      <PageHeader title="Settings" subtitle={`Organization ID: ${u.org.slug}`} />
      <section className="card mb-6 p-5">
        <h2 className="font-semibold">Single sign-on (OIDC)</h2>
        <p className="mb-4 mt-1 text-sm text-zinc-500">Works with Okta, Microsoft Entra ID, Google Workspace, Auth0, OneLogin, Keycloak. Register redirect URI <code className="rounded bg-zinc-100 px-1">{app}/api/auth/sso/callback</code>.</p>
        <form action={saveSso} className="grid gap-3 md:grid-cols-2">
          <div><label className="label">Issuer URL</label><input name="issuer" defaultValue={sso?.issuer} className="input" placeholder="https://login.microsoftonline.com/<tenant>/v2.0" required /></div>
          <div><label className="label">Client ID</label><input name="clientId" defaultValue={sso?.clientId} className="input" required /></div>
          <div><label className="label">Client secret {sso && "(leave blank to keep)"}</label><input name="clientSecret" type="password" className="input" required={!sso} /></div>
          <div><label className="label">Email domains (comma separated)</label><input name="emailDomains" defaultValue={sso?.emailDomains} className="input" placeholder="acme.com, acme.co.uk" required /></div>
          <div><label className="label">Role for new SSO users</label><select name="defaultRole" defaultValue={sso?.defaultRole ?? "VIEWER"} className="input">{INTERNAL_ROLES.filter((r) => r !== "OWNER").map((r) => <option key={r} value={r}>{ROLE_LABELS[r as Role]}</option>)}</select></div>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="jit" defaultChecked={sso?.jitProvision ?? true} /> Create accounts on first sign-in (JIT)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="enforce" defaultChecked={u.org.ssoEnforced} /> Require SSO for staff (owners keep password as break-glass)</label>
          </div>
          <div><button className="btn-primary">Save SSO</button></div>
        </form>
      </section>

      <section className="card mb-6 p-5">
        <h2 className="font-semibold">SCIM provisioning</h2>
        <p className="mb-4 mt-1 text-sm text-zinc-500">Let your identity provider create, update and deactivate users automatically. Base URL <code className="rounded bg-zinc-100 px-1">{app}/api/scim/v2</code>, bearer token below. Send a role in <code>roles[0].value</code> (ADMIN, MANAGER, REVIEWER, VIEWER) or the SSO default is used.</p>
        <ScimTokenForm />
        {tokens.length > 0 && (
          <table className="table mt-3"><thead><tr><th>Name</th><th>Created</th><th /></tr></thead>
            <tbody>{tokens.map((t) => <tr key={t.id}><td>{t.name}</td><td>{fmtDate(t.createdAt)}</td><td className="text-right"><form action={revokeScimToken}><input type="hidden" name="id" value={t.id} /><button className="btn-danger btn-sm">Revoke</button></form></td></tr>)}</tbody></table>
        )}
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Data retention</h2>
        <p className="mb-4 mt-1 text-sm text-zinc-500">Submissions, evidence files and answer history are kept for at least 24 months, then purged by the scheduler.</p>
        <form action={saveRetention} className="flex items-end gap-2">
          <div><label className="label">Keep data for (months, min 24)</label><input name="months" type="number" min={24} max={240} defaultValue={u.org.retentionMonths} className="input w-40" /></div>
          <button className="btn-secondary">Save</button>
        </form>
      </section>
    </>
  );
}
