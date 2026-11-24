import { PrismaClient } from "@prisma/client";

/** Netlify injects NETLIFY_DB_URL at runtime; locally use DATABASE_URL. */
function url() {
  const raw = process.env.NETLIFY_DB_URL || process.env.DATABASE_URL;
  if (!raw) return undefined;
  // Serverless: keep the per-instance pool small.
  if (process.env.NETLIFY_DB_URL && !/connection_limit=/.test(raw)) return raw + (raw.includes("?") ? "&" : "?") + "connection_limit=3";
  return raw;
}

const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? new PrismaClient({ datasourceUrl: url() });
if (process.env.NODE_ENV !== "production") g.prisma = db;
