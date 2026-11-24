import { NextRequest, NextResponse } from "next/server";
import { accessByToken } from "@/lib/survey-access";
import { fileResponse } from "@/lib/file-response";
export async function GET(_: NextRequest, ctx: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await ctx.params;
  const a = await accessByToken(token);
  const att = a?.sub.attachments.find((x) => x.id === id);
  if (!att) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return fileResponse(att);
}
