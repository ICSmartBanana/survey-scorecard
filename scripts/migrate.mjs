#!/usr/bin/env node
/**
 * Applies prisma/sql/*.sql to the database in filename order and records each file in _assay_migrations.
 *
 *   npm run db:migrate                 apply pending files
 *   npm run db:migrate -- --baseline   mark every current file as applied without running it
 *                                      (for a database that already has the schema, e.g. created with db:push)
 *   npm run db:migrate -- --status     show what would run, change nothing
 *
 * Reads DATABASE_URL (or NETLIFY_DB_URL). If the URL has ?schema=<name> the migrations and the tracking
 * table go into that schema (created if missing); otherwise into "public" — the same schema Prisma uses at runtime.
 * Each file runs in its own transaction. Already-applied files must not change: edit nothing in
 * prisma/sql that has shipped — add a new file instead.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { splitSql, checksum, schemaFromUrl, quoteIdent, planMigrations } from "./migrate-lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
const BASELINE = args.has("--baseline");
const STATUS = args.has("--status");
const DIR = path.resolve(process.env.MIGRATIONS_DIR ?? path.join(here, "..", "prisma", "sql"));
const TABLE = "_assay_migrations";

const url = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
// Prisma uses "public" unless the URL names a schema; do the same so the app finds the tables.
const schema = schemaFromUrl(url) ?? "public";
const db = new PrismaClient({ datasourceUrl: url });
const T = `${quoteIdent(schema)}.${quoteIdent(TABLE)}`;

function readFiles() {
  return fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((name) => {
      const content = fs.readFileSync(path.join(DIR, name), "utf8");
      return { name, content, checksum: checksum(content) };
    });
}

async function main() {
  await db.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schema)}`);
  await db.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS ${T} ("name" TEXT PRIMARY KEY, "checksum" TEXT NOT NULL, "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "baseline" BOOLEAN NOT NULL DEFAULT false)`,
  );
  const files = readFiles();
  const applied = await db.$queryRawUnsafe(`SELECT "name", "checksum" FROM ${T} ORDER BY "name"`);
  const { pending, modified, missing } = planMigrations(files, applied);

  if (modified.length) {
    console.error(`Refusing to continue: these already-applied migrations were modified since they ran:\n  ${modified.join("\n  ")}`);
    console.error("Restore the original files and put schema changes in a new, later-numbered file.");
    process.exitCode = 1;
    return;
  }
  if (missing.length) console.warn(`Note: applied migrations no longer on disk (ignored): ${missing.join(", ")}`);
  console.log(`Schema: ${schema} · ${files.length} file(s), ${applied.length} applied, ${pending.length} pending.`);
  if (STATUS || !pending.length) {
    for (const p of pending) console.log(`  pending  ${p}`);
    if (!pending.length) console.log("Database is up to date.");
    return;
  }

  if (BASELINE) {
    for (const name of pending) {
      const f = files.find((x) => x.name === name);
      await db.$executeRawUnsafe(`INSERT INTO ${T} ("name", "checksum", "baseline") VALUES ($1, $2, true)`, f.name, f.checksum);
      console.log(`  baseline ${name}`);
    }
    console.log("Baseline recorded. Future runs apply only newer files.");
    return;
  }

  // Guard: a database created with `prisma db push` (or by hand) already has the tables but no history.
  if (!applied.length) {
    const rows = await db.$queryRawUnsafe(
      `SELECT 1 FROM information_schema.tables WHERE table_name = 'Organization' AND table_schema = $1 LIMIT 1`,
      schema,
    );
    if (rows.length) {
      console.error("This database already has Assay tables but no migration history.");
      console.error("If its schema matches the current release, run once with --baseline, then use db:migrate as normal.");
      process.exitCode = 1;
      return;
    }
  }

  for (const name of pending) {
    const f = files.find((x) => x.name === name);
    const statements = splitSql(f.content);
    const started = Date.now();
    await db.$transaction(
      async (tx) => {
        // Unqualified names in the generated SQL land in the target schema (SET LOCAL ends with the transaction).
        await tx.$executeRawUnsafe(`SET LOCAL search_path TO ${quoteIdent(schema)}`);
        for (const stmt of statements) await tx.$executeRawUnsafe(stmt);
        await tx.$executeRawUnsafe(`INSERT INTO ${T} ("name", "checksum") VALUES ($1, $2)`, f.name, f.checksum);
      },
      { maxWait: 60_000, timeout: 30 * 60_000 },
    );
    console.log(`  applied  ${name} (${statements.length} statements, ${Date.now() - started} ms)`);
  }
  console.log("Migrations complete.");
}

main()
  .catch((e) => {
    console.error("Migration failed:", e?.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
