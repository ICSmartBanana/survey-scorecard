import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

/** Local-disk object store. Swap for S3/GCS by keeping the same three functions. */
const ROOT = () => path.resolve(process.env.UPLOAD_DIR ?? "./uploads");

export async function putObject(orgId: string, filename: string, data: Buffer) {
  const sha256 = crypto.createHash("sha256").update(data).digest("hex");
  const safe = filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(-120);
  const rel = path.join(orgId, `${Date.now()}-${sha256.slice(0, 12)}-${safe}`);
  const abs = path.join(ROOT(), rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, data);
  return { storagePath: rel, sha256 };
}

export async function getObject(rel: string): Promise<Buffer> {
  const abs = path.resolve(ROOT(), rel);
  if (!abs.startsWith(ROOT() + path.sep)) throw new Error("Invalid storage path");
  return fs.readFile(abs);
}

export async function deleteObject(rel: string) {
  const abs = path.resolve(ROOT(), rel);
  if (!abs.startsWith(ROOT() + path.sep)) return;
  await fs.rm(abs, { force: true });
}

export function absolutePath(rel: string) {
  const abs = path.resolve(ROOT(), rel);
  if (!abs.startsWith(ROOT() + path.sep)) throw new Error("Invalid storage path");
  return abs;
}
