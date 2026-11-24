import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/rbac";
import { INTERNAL_ROLES, type Role } from "@/lib/types";
import { PageHeader, fmtDate } from "@/components/ui";
import { CsvImport } from "@/components/csv-import";
import { importUsers, updateUser } from "./actions";

export default async function UsersPage() {
  const me = await requireUser("users.manage");
  const users = await db.user.findMany({ where: { orgId: me.orgId, vendorId: null }, orderBy: [{ active: "desc" }, { name: "asc" }] });
  return (
    <>
      <PageHeader title="People" subtitle="Everyone in your organization. Vendor users are managed on each vendor's page." />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <CsvImport action={importUsers} title="Add your whole organization at once" columns="email, name, role, department, vendor"
          extra={<label className="flex items-center gap-2 text-sm"><input type="checkbox" name="invite" defaultChecked /> Email each new user their sign-in details</label>} />
        <div className="card space-y-2 p-4 text-sm text-stone-600">
          <div className="font-semibold text-stone-900">Roles</div>
          <p><b>Owner / Admin</b>: everything, including people, SSO and settings.</p>
          <p><b>Manager</b>: vendors, templates, rating framework, surveys, reviews.</p>
          <p><b>Reviewer</b>: review and approve vendor submissions.</p>
          <p><b>Viewer</b>: read-only dashboards and history.</p>
          <p className="pt-2">Rows with a <code>vendor</code> column become vendor users (Vendor admin / contributor / viewer). Using Okta or Entra ID? Turn on <b>SCIM provisioning</b> in Settings to keep this list in sync automatically.</p>
        </div>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Department</th><th>Last sign-in</th><th>Role & access</th></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id} className={u.active ? "" : "opacity-50"}>
              <td className="font-medium">{u.name}</td><td>{u.email}</td><td>{u.department ?? "—"}</td><td>{fmtDate(u.lastLoginAt)}</td>
              <td>
                <form action={updateUser} className="flex items-center gap-2">
                  <input type="hidden" name="userId" value={u.id} />
                  <select name="role" defaultValue={u.role} className="input w-32 py-1">{INTERNAL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r as Role]}</option>)}</select>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="active" defaultChecked={u.active} /> active</label>
                  <button className="btn-secondary btn-sm">Save</button>
                </form>
              </td>
            </tr>))}
          </tbody>
        </table>
      </div>
    </>
  );
}
