import crypto from "node:crypto";

/** AES-256-GCM for connector credentials at rest. Key: CONNECTOR_SECRET_KEY (any string; hashed to 32 bytes). */
function key() {
  const k = process.env.CONNECTOR_SECRET_KEY || (process.env.NODE_ENV === "production" ? "" : "dev-only-connector-key");
  if (!k) throw new Error("CONNECTOR_SECRET_KEY is not set");
  return crypto.createHash("sha256").update(k).digest();
}

export function encryptJson(obj: unknown): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptJson<T = Record<string, unknown>>(s: string | null | undefined): T {
  if (!s) return {} as T;
  const [v, iv, tag, data] = s.split(".");
  if (v !== "v1") throw new Error("Unknown secret format");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8")) as T;
}

/** Show that a secret exists without revealing it. */
export const mask = (s?: string | null) => (s ? `${"•".repeat(6)}${s.slice(-4)}` : "");
