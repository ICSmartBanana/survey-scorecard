"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { importUsersCsv } from "@/lib/import-users";
import { INTERNAL_ROLES } from "@/lib/types";

export async function importUsers(_: unknown, form: FormData): Promise<{ message: string }> {
  const u = await requireUser("users.manage");
  const file = form.get("file") as File | null;
  const csv = file && file.size ? await file.text() : String(form.get("csv") ?? "");
  if (!csv.trim()) return { message: "Choose a CSV file or paste CSV text." };
  const r = await importUsersCsv(u.orgId, u.id, csv, form.get("invite") === "on");
  revalidatePath("/users");
  return { message: `${r.created} created, ${r.updated} updated.${r.errors.length ? ` ${r.errors.length} row(s) skipped: ${r.errors.slice(0, 5).map((e) => `row ${e.row} ${e.message}`).join("; ")}` : ""}` };
}

export async function updateUser(form: FormData) {
  const me = await requireUser("users.manage");
  const id = String(form.get("userId"));
  const role = String(form.get("role"));
  const active = form.get("active") === "on";
  const target = await db.user.findFirstOrThrow({ where: { id, orgId: me.orgId, vendorId: null } });
  if (!(INTERNAL_ROLES as readonly string[]).includes(role)) throw new Error("Invalid role");
  if (target.role === "OWNER" && me.role !== "OWNER") throw new Error("Only an owner can change an owner");
  if (role === "OWNER" && me.role !== "OWNER") throw new Error("Only an owner can grant owner");
  if (target.id === me.id && (role !== me.role || !active)) throw new Error("You can't demote or deactivate yourself");
  await db.user.update({ where: { id }, data: { role, active } });
  if (!active) await db.session.deleteMany({ where: { userId: id } });
  await audit(me.orgId, me.id, "user.updated", "User", id, { role, active });
  revalidatePath("/users");
}
