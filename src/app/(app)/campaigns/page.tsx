import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { PageHeader, StatusBadge, Empty, fmtDate } from "@/components/ui";
import { runNow } from "./actions";

const FREQ: Record<string, string> = { ONCE: "One-time", MONTHLY: "Monthly", QUARTERLY: "Quarterly", YEARLY: "Yearly" };

export default async function CampaignsPage() {
  const user = await requireUser();
  const campaigns = await db.campaign.findMany({
    where: { orgId: user.orgId }, orderBy: { createdAt: "desc" },
    include: { templateVersion: { include: { template: true } }, _count: { select: { vendors: true } }, submissions: { select: { status: true } } },
  });
  const manage = can(user.role, "campaigns.manage");
  return (
    <>
      <PageHeader title="Surveys & schedules" subtitle="Each schedule sends a template to many vendors every month, quarter or year, with reminders and overdue notices."
        actions={manage && <>
          <form action={runNow}><button className="btn-secondary" title="The scheduler also runs automatically">Run scheduler now</button></form>
          <Link data-tour="campaigns-new" href="/campaigns/new" className="btn-primary">New schedule</Link>
        </>} />
      {campaigns.length ? (
        <div data-tour="campaigns-list" className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Name</th><th>Template</th><th>Frequency</th><th>Vendors</th><th>Responses</th><th>Started</th><th>Status</th></tr></thead>
            <tbody>{campaigns.map((c) => {
              const done = c.submissions.filter((s) => s.status === "SUBMITTED" || s.status === "APPROVED").length;
              return (
                <tr key={c.id}>
                  <td><Link href={`/campaigns/${c.id}`} className="font-medium hover:underline">{c.name}</Link></td>
                  <td>{c.templateVersion.template.name} <span className="text-xs text-stone-500">v{c.templateVersion.version}</span></td>
                  <td>{c.collector === "PUBLIC" ? "Public link" : FREQ[c.frequency]}</td><td>{c.collector === "PUBLIC" ? "—" : c._count.vendors}</td><td>{done}/{c.submissions.length}</td><td>{fmtDate(c.startDate)}</td><td><StatusBadge status={c.status} /></td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      ) : <Empty title="No surveys scheduled" href={manage ? "/campaigns/new" : undefined} cta="Schedule your first survey">Pick a template, choose vendors, set monthly/quarterly/yearly — Assay handles invites and reminders.</Empty>}
    </>
  );
}
