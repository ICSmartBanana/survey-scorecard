// Pure helpers for scripts/migrate.mjs (kept separate so they can be unit-tested without a database).
import crypto from "node:crypto";

/**
 * Splits a SQL script into individual statements on top-level semicolons.
 * Respects -- line comments, nested block comments, 'single-quoted' strings (with '' escapes),
 * E'escaped' strings, "quoted identifiers" and $tag$ dollar-quoted bodies (functions, DO blocks).
 * Comment-only fragments are dropped.
 * @param {string} sql
 * @returns {string[]}
 */
export function splitSql(sql) {
  const out = [];
  let cur = "";
  let i = 0;
  const n = sql.length;
  const flush = () => {
    const stmt = cur.trim();
    if (stmt && stripComments(stmt).trim()) out.push(stmt);
    cur = "";
  };
  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? n : end + 1;
      cur += sql.slice(i, stop);
      i = stop;
    } else if (c === "/" && next === "*") {
      let depth = 1;
      let j = i + 2;
      while (j < n && depth > 0) {
        if (sql[j] === "/" && sql[j + 1] === "*") { depth++; j += 2; }
        else if (sql[j] === "*" && sql[j + 1] === "/") { depth--; j += 2; }
        else j++;
      }
      cur += sql.slice(i, j);
      i = j;
    } else if (c === "'" || c === '"') {
      // E'...' strings allow backslash escapes; plain strings / identifiers only doubled quotes.
      const backslash = c === "'" && /[eE]$/.test(cur) && !/[A-Za-z0-9_][eE]$/.test(cur);
      let j = i + 1;
      while (j < n) {
        if (backslash && sql[j] === "\\") { j += 2; continue; }
        if (sql[j] === c) {
          if (sql[j + 1] === c) { j += 2; continue; }
          break;
        }
        j++;
      }
      cur += sql.slice(i, j + 1);
      i = j + 1;
    } else if (c === "$") {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      // A $ that follows an identifier character is part of a name (e.g. a$b), and $1 is a parameter.
      if (m && !/[A-Za-z0-9_]$/.test(cur)) {
        const tag = m[0];
        const end = sql.indexOf(tag, i + tag.length);
        const stop = end === -1 ? n : end + tag.length;
        cur += sql.slice(i, stop);
        i = stop;
      } else {
        cur += c;
        i++;
      }
    } else if (c === ";") {
      flush();
      i++;
    } else {
      cur += c;
      i++;
    }
  }
  flush();
  return out;
}

function stripComments(s) {
  return s.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

/** sha256 of the file with line endings normalised, so a CRLF checkout doesn't look "modified". */
export function checksum(content) {
  return crypto.createHash("sha256").update(content.replace(/\r\n/g, "\n")).digest("hex");
}

/**
 * The Postgres schema Prisma would use for this URL (?schema=assay), or null for the default.
 * @param {string | undefined} url
 */
export function schemaFromUrl(url) {
  if (!url) return null;
  try {
    const s = new URL(url).searchParams.get("schema");
    return s && s.trim() ? s.trim() : null;
  } catch {
    return null;
  }
}

/** Double-quotes an identifier for interpolation into SQL. */
export function quoteIdent(name) {
  return '"' + String(name).replace(/"/g, '""') + '"';
}

/**
 * Decides what to do with each migration file.
 * @param {{ name: string, checksum: string }[]} files  sorted by name
 * @param {{ name: string, checksum: string }[]} applied rows from _assay_migrations
 * @returns {{ pending: string[], modified: string[], missing: string[] }}
 */
export function planMigrations(files, applied) {
  const done = new Map(applied.map((a) => [a.name, a.checksum]));
  const names = new Set(files.map((f) => f.name));
  const pending = [];
  const modified = [];
  for (const f of files) {
    if (!done.has(f.name)) pending.push(f.name);
    else if (done.get(f.name) !== f.checksum) modified.push(f.name);
  }
  const missing = applied.filter((a) => !names.has(a.name)).map((a) => a.name);
  return { pending, modified, missing };
}
