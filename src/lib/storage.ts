import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

/**
 * Object store for evidence files.
 *  - STORAGE_DRIVER=blobs  -> Netlify Blobs (site-wide store "evidence"), used in production on Netlify
 *  - otherwise             -> local disk under UPLOAD_DIR
 * Keys are generated server-side and never taken from user input.
 */
const blobsEnabled = () => process.env.STORAGE_DRIVER === "blobs";
const ROOT = () => path.resolve(process.env.UPLOAD_DIR ?? "./uploads");
const store = async () => (await import("@netlify/blobs")).getStore({ name: "evidence", consistency: "strong" });

export async function putObject(orgId: string, filename: string, data: Buffer) {
  const sha256 = crypto.createHash("sha256").update(data).digest("hex");
  const safe = filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(-120);
  const rel = `${orgId}/${Date.now()}-${sha256.slice(0, 12)}-${safe}`;
  if (blobsEnabled()) {
    await (await store()).set(rel, new Uint8Array(data).buffer as ArrayBuffer);
  } else {
    const abs = path.join(ROOT(), rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, data);
  }
  return { storagePath: rel, sha256 };
}

function localPath(rel: string) {
  const abs = path.resolve(ROOT(), rel);
  if (!abs.startsWith(ROOT() + path.sep)) throw new Error("Invalid storage path");
  return abs;
}

export async function getObject(rel: string): Promise<Buffer> {
  if (blobsEnabled()) {
    const data = await (await store()).get(rel, { type: "arrayBuffer" });
    if (data === null) throw new Error("File not found in storage");
    return Buffer.from(data);
  }
  return fs.readFile(localPath(rel));
}

export async function deleteObject(rel: string) {
  // Several attachments can point at one stored object (e.g. a duplicate upload); only delete when unreferenced.
  const { db } = await import("./db");
  if ((await db.attachment.count({ where: { storagePath: rel } })) > 1) return;
  if (blobsEnabled()) { await (await store()).delete(rel); return; }
  try { await fs.rm(localPath(rel), { force: true }); } catch { /* ignore */ }
}
