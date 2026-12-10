import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applyPreferencePatch, parsePreferences } from "@/lib/preferences";

export async function GET() {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json(parsePreferences(u.preferences));
}

/** Body: { hints?, surveyView?, tourDone?, resetTours? } — merged into the signed-in user's preferences. */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const next = applyPreferencePatch(parsePreferences(u.preferences), await req.json().catch(() => ({})));
  await db.user.update({ where: { id: u.id }, data: { preferences: next as never } });
  return NextResponse.json(next);
}
