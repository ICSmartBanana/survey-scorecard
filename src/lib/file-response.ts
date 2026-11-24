import { NextResponse } from "next/server";
import { getObject } from "./storage";
export async function fileResponse(att: { storagePath: string; mimeType: string; filename: string }) {
  const data = await getObject(att.storagePath);
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "content-type": att.mimeType,
      "content-disposition": `inline; filename="${att.filename.replace(/["\\\r\n]/g, "_")}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "cache-control": "private, no-store",
    },
  });
}
