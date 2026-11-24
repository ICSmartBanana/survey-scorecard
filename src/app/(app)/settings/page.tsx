import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/rbac";
import { INTERNAL_ROLES, type Role } from "@/lib/types";
import { PageHeader, fmtDate } from "@/components/ui";
import { saveSso, revokeScimToken, saveRetention, deleteWebhook, testWebhook } from "./actions";
import { BrandingForm } from "./branding-form";
import { WebhookForm } from "./webhook-form";
import { appName, parseBranding } from "@/lib/brand";
import { can } from "@/lib/rbac";
import { EVENT_LABELS, WEBHOOK_EVENTS, SIGNATURE_HEADER, parseEvents } from "@/lib/webhooks";
import { ScimTokenForm } from "./scim-token";

export default async function SettingsPage() {
  const u = await requireUser("sso.manage");
  const manageHooks = can(u.role, "integrations.manage");
  const [sso, tokens, hooks] = await Promise.all([
    db.ssoConfig.findUnique({ where: { orgId: u.orgId } }), db.scimToken.findMany({ where: { orgId: u.orgId } }),
    manageHooks ? db.webhook.findMany({ where: { orgId: u.orgId }, orderBy: { createdAt: "asc" } }) : Promise.resolve([]),
  ]);
  const branding = parseBranding(u.org.branding);
  const orgSettings = (u.org.settings ?? {}) as { defaultLanguage?: string };
  const app = process.env.APP_URL ?? "http://localhost:3000";
  return (
    <>
      <PageHeader title="Settings" subtitle={`Organization ID: ${u.org.slug}`} />
      <section className="card mb-6 p-5">
        <h2 className="text-3xl">Single sign-on (OIDC)</h2>
        <p className="mb-4 mt-1 text-sm text-stone-500">Works with Okta, Microsoft Entra ID, Google Workspace, Auth0, OneLogin, Keycloak. Register redirect URI <code className="rounded bg-stone-100 px-1">{app}/api/auth/sso/callback</code>.</p>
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
        <h2 className="text-3xl">SCIM provisioning</h2>
        <p className="mb-4 mt-1 text-sm text-stone-500">Let your identity provider create, update and deactivate users automatically. Base URL <code className="rounded bg-stone-100 px-1">{app}/api/scim/v2</code>, bearer token below. Send a role in <code>roles[0].value</code> (ADMIN, MANAGER, REVIEWER, VIEWER) or the SSO default is used.</p>
        <ScimTokenForm />
        {tokens.length > 0 && (
          <table className="table mt-3"><thead><tr><th>Name</th><th>Created</th><th /></tr></thead>
            <tbody>{tokens.map((t) => <tr key={t.id}><td>{t.name}</td><td>{fmtDate(t.createdAt)}</td><td className="text-right"><form action={revokeScimToken}><input type="hidden" name="id" value={t.id} /><button className="btn-danger btn-sm">Revoke</button></form></td></tr>)}</tbody></table>
        )}
      </section>

      <section className="card mb-6 p-5" id="branding">
        <h2 className="text-3xl">Branding</h2>
        <p className="mb-4 mt-1 text-sm text-stone-500">Shown to vendors on survey links, public survey pages and the supplier portal, and used in emails (sender name and footer).</p>
        <BrandingForm branding={branding} defaultLanguage={orgSettings.defaultLanguage} productName={appName()} />
      </section>

      {manageHooks && (
        <section className="card mb-6 p-5" id="webhooks">
          <h2 className="text-3xl">Webhooks</h2>
          <p className="mb-4 mt-1 text-sm text-stone-500">We POST JSON <code className="rounded bg-stone-100 px-1">{"{ event, occurredAt, data }"}</code> to your endpoint. Verify the <code className="rounded bg-stone-100 px-1">{SIGNATURE_HEADER}: sha256=…</code> header: HMAC-SHA256 of the raw request body with the signing secret. Deliveries time out after 5 seconds and are not retried.</p>
          {hooks.length > 0 && (
            <div className="mb-4 overflow-x-auto"><table className="table"><thead><tr><th>URL</th><th>Events</th><th>Last delivery</th><th /></tr></thead>
              <tbody>{hooks.map((h) => (
                <tr key={h.id}>
                  <td className="max-w-xs break-all font-mono text-xs">{h.url}</td>
                  <td className="text-xs">{parseEvents(h.events).join(", ")}</td>
                  <td className="text-xs">{h.lastDeliveryAt ? <><span className={`badge ${h.lastError ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>{h.lastStatus ?? "error"}</span> {fmtDate(h.lastDeliveryAt)}{h.lastError && <div className="mt-0.5 text-red-700">{h.lastError}</div>}</> : <span className="text-stone-400">never</span>}</td>
                  <td className="whitespace-nowrap text-right">
                    <form action={testWebhook} className="inline"><input type="hidden" name="id" value={h.id} /><button className="btn-secondary btn-sm">Send test</button></form>{" "}
                    <form action={deleteWebhook} className="inline"><input type="hidden" name="id" value={h.id} /><button className="btn-danger btn-sm">Remove</button></form>
                  </td>
                </tr>
              ))}</tbody></table></div>
          )}
          <WebhookForm events={WEBHOOK_EVENTS.map((e) => ({ value: e, label: EVENT_LABELS[e] }))} />
        </section>
      )}

      <section className="card p-5">
        <h2 className="text-3xl">Data retention</h2>
        <p className="mb-4 mt-1 text-sm text-stone-500">Submissions, evidence files and answer history are kept for at least 24 months, then purged by the scheduler.</p>
        <form action={saveRetention} className="flex items-end gap-2">
          <div><label className="label">Keep data for (months, min 24)</label><input name="months" type="number" min={24} max={240} defaultValue={u.org.retentionMonths} className="input w-40" /></div>
          <button className="btn-secondary">Save</button>
        </form>
      </section>
    </>
  );
}
