import { db } from "./db";
import { countryCode } from "./emission-factors";
import { computeScore, type GroupDef, type ParamDef } from "./scoring";
import type { Scoring, TemplateDefinition } from "./types";
import type { Prisma } from "@prisma/client";
import { fireInBackground } from "./webhooks";

/** Score a submission against the org's current rating framework and persist the result. */
export async function scoreSubmission(submissionId: string) {
  const sub = await db.submission.findUniqueOrThrow({
    where: { id: submissionId },
    include: { campaign: { include: { templateVersion: true } }, vendor: { select: { name: true, code: true, category: true, country: true } } },
  });
  if (!sub.vendorId) return null; // public anonymous responses aren't vendor-rated
  const vendorId = sub.vendorId;
  const [params, groups] = await Promise.all([
    db.parameter.findMany({ where: { orgId: sub.orgId }, include: { group: true } }),
    db.parameterGroup.findMany({ where: { orgId: sub.orgId }, include: { parent: true } }),
  ]);
  const def = sub.campaign.templateVersion.definition as unknown as TemplateDefinition;

  // Only score parameters whose inputs exist in this template (so one framework can span many templates).
  const prev = await db.scoreResult.findFirst({
    where: { vendorId, periodEnd: { lt: sub.periodEnd }, submission: { campaignId: sub.campaignId } },
    orderBy: { periodEnd: "desc" },
  });
  const prevCtx = prev ? { ...(prev.metrics as Record<string, unknown>), ...Object.fromEntries(Object.entries(prev.parameters as Record<string, { raw: number }>).map(([k, v]) => [k, v.raw])) } : {};
  const prevAnswers = prev ? ((await db.submission.findUnique({ where: { id: prev.submissionId } }))?.answers as Record<string, unknown>) ?? {} : {};

  const pd: ParamDef[] = params.map((p) => ({ key: p.key, name: p.name, groupKey: p.group?.key, weight: p.weight, expression: p.expression, scoring: p.scoring as unknown as Scoring }));
  const gd: GroupDef[] = groups.map((g) => ({ key: g.key, name: g.name, parentKey: g.parent?.key, weight: g.weight }));
  const days = Math.round((sub.periodEnd.getTime() - sub.periodStart.getTime()) / 86400000) + 1;

  const out = computeScore(def, pd, gd, sub.answers as Record<string, unknown>, {
    prev: { ...prevAnswers, ...prevCtx },
    period: { days, key: sub.periodKey },
    // vendor.country is ISO alpha-2 where recognisable so formulas can do ef("grid_" + vendor.country)
    vendor: sub.vendor ? { ...sub.vendor, country: countryCode(sub.vendor.country) ?? sub.vendor.country } : null,
  });

  const data = {
    orgId: sub.orgId, vendorId, periodKey: sub.periodKey, periodEnd: sub.periodEnd,
    metrics: out.metrics as Prisma.InputJsonValue, parameters: out.parameters as Prisma.InputJsonValue,
    groups: out.groups as Prisma.InputJsonValue, total: out.total ?? 0, grade: out.grade, computedAt: new Date(),
  };
  const result = await db.scoreResult.upsert({ where: { submissionId }, create: { submissionId, ...data }, update: data });
  fireInBackground(sub.orgId, "score.updated", { submissionId, vendorId, periodKey: sub.periodKey, total: out.total, grade: out.grade, groups: out.groups, computedAt: data.computedAt.toISOString() });
  return result;
}
