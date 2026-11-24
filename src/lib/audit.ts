import { db } from "./db";
import type { Prisma } from "@prisma/client";
export async function audit(orgId: string, actorId: string | null | undefined, action: string, entity: string, entityId?: string | null, data?: Prisma.InputJsonValue) {
  await db.auditLog.create({ data: { orgId, actorId: actorId ?? null, action, entity, entityId: entityId ?? null, data } });
}
