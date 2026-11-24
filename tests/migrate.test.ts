import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { splitSql, checksum, schemaFromUrl, quoteIdent, planMigrations } from "../scripts/migrate-lib.mjs";

describe("splitSql", () => {
  it("splits on top-level semicolons and drops comment-only fragments", () => {
    const sql = `-- CreateTable\nCREATE TABLE "A" ("id" TEXT);\n\n-- CreateIndex\nCREATE INDEX "A_i" ON "A"("id");\n-- trailing comment\n`;
    expect(splitSql(sql)).toEqual(['-- CreateTable\nCREATE TABLE "A" ("id" TEXT)', '-- CreateIndex\nCREATE INDEX "A_i" ON "A"("id")']);
  });

  it("ignores semicolons inside strings, identifiers and comments", () => {
    const sql = `INSERT INTO "x;y" VALUES ('a;b', 'it''s;ok'); -- c;d\n/* e; /* nested; */ f; */ SELECT 1;`;
    const parts = splitSql(sql);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toBe(`INSERT INTO "x;y" VALUES ('a;b', 'it''s;ok')`);
    expect(parts[1]).toContain("SELECT 1");
  });

  it("keeps dollar-quoted bodies intact", () => {
    const sql = `CREATE FUNCTION f() RETURNS int AS $fn$ BEGIN RETURN 1; END; $fn$ LANGUAGE plpgsql;\nDO $$ BEGIN PERFORM 1; END $$;\nSELECT $1;`;
    const parts = splitSql(sql);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toContain("RETURN 1; END; $fn$ LANGUAGE plpgsql");
    expect(parts[1]).toBe("DO $$ BEGIN PERFORM 1; END $$");
  });

  it("handles E'' strings with backslash-escaped quotes", () => {
    expect(splitSql(`SELECT E'a\\';b'; SELECT 2`)).toEqual([`SELECT E'a\\';b'`, "SELECT 2"]);
  });

  it("splits the shipped migrations into the expected statements", () => {
    const dir = path.join(__dirname, "..", "prisma", "sql");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
      const content = fs.readFileSync(path.join(dir, f), "utf8");
      const parts = splitSql(content);
      expect(parts.length).toBeGreaterThan(0);
      // Prisma's generated SQL ends every statement with ";" at end of line.
      expect(parts.length).toBe((content.match(/;\s*$/gm) ?? []).length);
    }
  });
});

describe("migration helpers", () => {
  it("checksum ignores CRLF vs LF", () => {
    expect(checksum("a\r\nb\r\n")).toBe(checksum("a\nb\n"));
    expect(checksum("a\nb")).not.toBe(checksum("a\nc"));
  });

  it("reads ?schema= from the database URL", () => {
    expect(schemaFromUrl("postgres://u@h:6543/postgres?pgbouncer=true&schema=assay")).toBe("assay");
    expect(schemaFromUrl("postgres://u@h/db")).toBeNull();
    expect(schemaFromUrl(undefined)).toBeNull();
    expect(schemaFromUrl("not a url")).toBeNull();
  });

  it("quotes identifiers", () => {
    expect(quoteIdent('we"ird')).toBe('"we""ird"');
  });

  it("plans pending, modified and missing files", () => {
    const files = [{ name: "0001.sql", checksum: "a" }, { name: "0002.sql", checksum: "b2" }, { name: "0003.sql", checksum: "c" }];
    const applied = [{ name: "0001.sql", checksum: "a" }, { name: "0002.sql", checksum: "b" }, { name: "0000_old.sql", checksum: "z" }];
    expect(planMigrations(files, applied)).toEqual({ pending: ["0003.sql"], modified: ["0002.sql"], missing: ["0000_old.sql"] });
  });
});
