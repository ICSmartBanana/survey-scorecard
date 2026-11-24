"use server";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { validate } from "@/lib/formula";
import type { Scoring } from "@/lib/types";

const KEY = /^[a-z][a-z0-9_]*$/;

export async function saveGroup(form: FormData) {
  const u = await requireUser("framework.manage");
  const key = String(form.get("key")).trim();
  if (!KEY.test(key)) throw new Error("Key must be lowercase letters, digits and underscores");
  const parentId = String(form.get("parentId") || "") || null;
  const data = { name: String(form.get("name")).trim(), weight: Number(form.get("weight") || 1), parentId };
  await db.parameterGroup.upsert({ where: { orgId_key: { orgId: u.orgId, key } }, create: { orgId: u.orgId, key, ...data }, update: data });
  await audit(u.orgId, u.id, "framework.group_saved", "ParameterGroup", key, data);
  revalidatePath("/framework");
}

export async function deleteGroup(form: FormData) {
  const u = await requireUser("framework.manage");
  const id = String(form.get("id"));
  await db.parameter.updateMany({ where: { orgId: u.orgId, groupId: id }, data: { groupId: null } });
  await db.parameterGroup.updateMany({ where: { orgId: u.orgId, parentId: id }, data: { parentId: null } });
  await db.parameterGroup.deleteMany({ where: { id, orgId: u.orgId } });
  revalidatePath("/framework");
}

export async function saveParameter(_: unknown, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const u = await requireUser("framework.manage");
  const key = String(form.get("key")).trim();
  if (!KEY.test(key)) return { error: "Key must be lowercase letters, digits and underscores." };
  const expression = String(form.get("expression")).trim();
  const exprErr = validate(expression);
  if (exprErr) return { error: `Formula: ${exprErr}` };
  const method = String(form.get("method"));
  let scoring: Scoring;
  if (method === "linear") scoring = { method, min: Number(form.get("min")), max: Number(form.get("max")), higherIsBetter: form.get("higherIsBetter") === "on" };
  else if (method === "bands") {
    const bands = String(form.get("bands")).split(",").map((s) => s.trim()).filter(Boolean).map((p) => { const [gte, score] = p.split(":").map(Number); return { gte, score }; });
    if (!bands.length || bands.some((b) => !Number.isFinite(b.gte) || !Number.isFinite(b.score))) return { error: "Bands look like 95:100, 90:75, 0:20" };
    scoring = { method, bands, higherIsBetter: form.get("higherIsBetter") === "on" };
  } else {
    const e = String(form.get("scoreExpression") || "value");
    const err = validate(e);
    if (err) return { error: `Score formula: ${err}` };
    scoring = { method: "formula", expression: e };
  }
  const data = {
    name: String(form.get("name")).trim(), unit: String(form.get("unit") || "") || null, description: String(form.get("description") || "") || null,
    weight: Number(form.get("weight") || 1), expression, scoring: scoring as unknown as Prisma.InputJsonValue, groupId: String(form.get("groupId") || "") || null,
  };
  await db.parameter.upsert({ where: { orgId_key: { orgId: u.orgId, key } }, create: { orgId: u.orgId, key, ...data }, update: data });
  await audit(u.orgId, u.id, "framework.parameter_saved", "Parameter", key, { expression, scoring } as unknown as Prisma.InputJsonValue);
  revalidatePath("/framework");
  return { ok: true };
}

export async function deleteParameter(form: FormData) {
  const u = await requireUser("framework.manage");
  await db.parameter.deleteMany({ where: { id: String(form.get("id")), orgId: u.orgId } });
  revalidatePath("/framework");
}
