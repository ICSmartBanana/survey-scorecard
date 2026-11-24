import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { CampaignForm } from "./form";

export default async function NewCampaign() {
  const user = await requireUser("campaigns.manage");
  const [templates, vendors] = await Promise.all([
    db.template.findMany({ where: { orgId: user.orgId, versions: { some: { published: true } } }, orderBy: { name: "asc" } }),
    db.vendor.findMany({ where: { orgId: user.orgId, status: "ACTIVE" }, orderBy: { name: "asc" } }),
  ]);
  const categories = [...new Set(vendors.map((v) => v.category).filter(Boolean))] as string[];
  return (
    <>
      <PageHeader title="New survey schedule" />
      <CampaignForm templates={templates.map((t) => ({ id: t.id, name: t.name }))} vendors={vendors.map((v) => ({ id: v.id, name: v.name, category: v.category }))} categories={categories} today={new Date().toISOString().slice(0, 10)} />
    </>
  );
}
