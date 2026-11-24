import { db } from "../db";
import { allQuestions, type TemplateDefinition } from "../types";

/** Fields a supplier's own systems can fill: vendor-answered questions of the active campaigns they are in. */
export async function vendorFillableFields(orgId: string, vendorId: string) {
  const campaigns = await db.campaign.findMany({ where: { orgId, status: "ACTIVE", vendors: { some: { vendorId } } }, include: { templateVersion: { select: { definition: true } } } });
  const out = new Map<string, string>();
  for (const c of campaigns) for (const q of allQuestions(c.templateVersion.definition as unknown as TemplateDefinition)) {
    if (q.answeredBy === "org" || ["file", "computed", "matrix", "ranking"].includes(q.type)) continue;
    const f = q.field ?? q.key;
    if (!out.has(f)) out.set(f, q.label);
  }
  return [...out].map(([field, label]) => ({ field, label }));
}
