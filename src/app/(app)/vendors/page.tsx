import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { PageHeader, GradeBadge, StatusBadge, Empty } from "@/components/ui";
import { createVendor } from "./actions";
import { CsvImport } from "@/components/csv-import";
import { importVendors } from "./actions";

export default async function VendorsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const q = (await searchParams).q ?? "";
  const vendors = await db.vendor.findMany({
    where: { orgId: user.orgId, ...(q ? { name: { contains: q } } : {}) },
    orderBy: { name: "asc" },
    include: { _count: { select: { users: true, submissions: true } }, scores: { orderBy: { periodEnd: "desc" }, take: 1 } },
  });
  const manage = can(user.role, "vendors.manage");
  return (
    <>
      <PageHeader
        title="Vendors"
        subtitle={`${vendors.length} vendor${vendors.length === 1 ? "" : "s"}`}
        actions={<>
          <a href="/api/vendors/scores-export?format=csv" className="btn-secondary btn-sm">Export scores (CSV)</a>
          <a href="/api/vendors/scores-export?format=xlsx" className="btn-secondary btn-sm">Export scores (Excel)</a>
        </>}
      />
      {manage && (
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <form data-tour="vendors-add" action={createVendor} className="card grid grid-cols-2 gap-3 p-4">
            <div className="font-hand col-span-2 text-2xl">Add a vendor</div>
            <input name="name" className="input col-span-2" placeholder="Vendor name" required />
            <input name="code" className="input" placeholder="Vendor code (optional)" />
            <input name="category" className="input" placeholder="Category" />
            <input name="contactName" className="input" placeholder="Contact name" />
            <input name="contactEmail" type="email" className="input" placeholder="Contact email (gets vendor admin)" />
            <button className="btn-primary col-span-2">Add vendor</button>
          </form>
          <div data-tour="vendors-import"><CsvImport action={importVendors} title="Bulk import vendors" columns="name, code, category, country, contact_email, contact_name" /></div>
        </div>
      )}
      <form className="mb-3"><input name="q" defaultValue={q} className="input max-w-xs" placeholder="Search vendors…" /></form>
      {vendors.length ? (
        <div data-tour="vendors-table" className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Vendor</th><th>Category</th><th>Users</th><th>Requests</th><th>Latest score</th><th>Status</th></tr></thead>
            <tbody>{vendors.map((v) => (
              <tr key={v.id}>
                <td><Link className="font-medium hover:underline" href={`/vendors/${v.id}`}>{v.name}</Link>{v.code && <div className="text-xs text-stone-500">{v.code}</div>}</td>
                <td>{v.category ?? "—"}</td><td>{v._count.users}</td><td>{v._count.submissions}</td>
                <td>{v.scores[0] ? <GradeBadge grade={v.scores[0].grade} score={v.scores[0].total} /> : <span className="text-stone-400">—</span>}</td>
                <td><StatusBadge status={v.status} /></td>
              </tr>))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No vendors yet">Add vendors one at a time or import a CSV.</Empty>}
    </>
  );
}
