/**
 * Safe formula engine. A small recursive-descent parser — no eval, no prototype access.
 *
 *   Numbers, strings ('x' or "x"), true/false/null
 *   Identifiers with dot access: kwh, prev.kwh, period.days
 *   Operators: + - * / % ^  == != < <= > >=  && || !  ?:   (+ concatenates strings)
 *   Functions: min max abs round floor ceil sqrt log pow clamp if coalesce
 *              sum avg count len contains days score pct_change
 *              ef(key) — emission factor from src/lib/emission-factors.ts, e.g. ef("grid_IN"); NaN if unknown
 */
import { efValue } from "./emission-factors";

type Node =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "lit"; v: boolean | null }
  | { t: "id"; path: string[] }
  | { t: "un"; op: string; a: Node }
  | { t: "bin"; op: string; a: Node; b: Node }
  | { t: "tern"; c: Node; a: Node; b: Node }
  | { t: "call"; fn: string; args: Node[] };

export class FormulaError extends Error {}

const TOKEN_RE = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)|(==|!=|<=|>=|&&|\|\||[-+*/%^<>!?:(),]))/y;

function tokenize(src: string): string[] {
  const out: string[] = [];
  TOKEN_RE.lastIndex = 0;
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    TOKEN_RE.lastIndex = pos;
    const m = TOKEN_RE.exec(src);
    if (!m) throw new FormulaError(`Unexpected character at ${pos}: "${src.slice(pos, pos + 10)}"`);
    out.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
    pos = TOKEN_RE.lastIndex;
  }
  return out;
}

const cache = new Map<string, Node>();

export function parse(src: string): Node {
  const hit = cache.get(src);
  if (hit) return hit;
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const next = () => toks[i++];
  const expect = (t: string) => {
    if (toks[i] !== t) throw new FormulaError(`Expected "${t}" but found "${toks[i] ?? "end"}"`);
    i++;
  };

  const BIN: [string[], number][] = [
    [["||"], 1], [["&&"], 2], [["==", "!="], 3], [["<", "<=", ">", ">="], 4],
    [["+", "-"], 5], [["*", "/", "%"], 6],
  ];
  const prec = (op: string) => BIN.find(([ops]) => ops.includes(op))?.[1] ?? 0;

  function ternary(): Node {
    const c = binary(1);
    if (peek() === "?") {
      next();
      const a = ternary();
      expect(":");
      const b = ternary();
      return { t: "tern", c, a, b };
    }
    return c;
  }
  function binary(min: number): Node {
    let left = unary();
    for (;;) {
      const op = peek();
      const p = op ? prec(op) : 0;
      if (!p || p < min) return left;
      next();
      const right = binary(p + 1);
      left = { t: "bin", op, a: left, b: right };
    }
  }
  function unary(): Node {
    const op = peek();
    if (op === "-" || op === "!" || op === "+") { next(); return { t: "un", op, a: unary() }; }
    return power();
  }
  function power(): Node {
    const base = primary();
    if (peek() === "^") { next(); return { t: "bin", op: "^", a: base, b: unary() }; }
    return base;
  }
  function primary(): Node {
    const tok = next();
    if (tok === undefined) throw new FormulaError("Unexpected end of formula");
    if (tok === "(") { const e = ternary(); expect(")"); return e; }
    if (/^\d/.test(tok)) return { t: "num", v: Number(tok) };
    if (tok[0] === "'" || tok[0] === '"') return { t: "str", v: tok.slice(1, -1).replace(/\\(.)/g, "$1") };
    if (tok === "true" || tok === "false") return { t: "lit", v: tok === "true" };
    if (tok === "null") return { t: "lit", v: null };
    if (/^[A-Za-z_]/.test(tok)) {
      if (peek() === "(") {
        next();
        const args: Node[] = [];
        if (peek() !== ")") {
          for (;;) { args.push(ternary()); if (peek() === ",") { next(); continue; } break; }
        }
        expect(")");
        const fn = tok.toLowerCase();
        if (!(fn in FUNCS)) throw new FormulaError(`Unknown function "${tok}"`);
        return { t: "call", fn, args };
      }
      return { t: "id", path: tok.split(".") };
    }
    throw new FormulaError(`Unexpected token "${tok}"`);
  }

  const ast = ternary();
  if (i < toks.length) throw new FormulaError(`Unexpected token "${toks[i]}"`);
  cache.set(src, ast);
  return ast;
}

type Val = unknown;
const num = (v: Val): number => {
  if (v === null || v === undefined || v === "") return NaN;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  const n = Number(String(v).replace(/,/g, ""));
  return n;
};
const flat = (args: Val[]): Val[] => args.flatMap((a) => (Array.isArray(a) ? a : [a]));
const nums = (args: Val[]) => flat(args).map(num).filter((n) => Number.isFinite(n));

const FUNCS: Record<string, (...a: Val[]) => Val> = {
  min: (...a) => Math.min(...nums(a)),
  max: (...a) => Math.max(...nums(a)),
  abs: (a) => Math.abs(num(a)),
  round: (a, d = 0) => { const f = 10 ** num(d); return Math.round(num(a) * f) / f; },
  floor: (a) => Math.floor(num(a)),
  ceil: (a) => Math.ceil(num(a)),
  sqrt: (a) => Math.sqrt(num(a)),
  log: (a) => Math.log(num(a)),
  pow: (a, b) => num(a) ** num(b),
  clamp: (v, lo, hi) => Math.min(num(hi), Math.max(num(lo), num(v))),
  if: (c, a, b) => (truthy(c) ? a : b),
  coalesce: (...a) => a.find((v) => v !== null && v !== undefined && v !== "" && !(typeof v === "number" && Number.isNaN(v))) ?? null,
  sum: (...a) => nums(a).reduce((s, n) => s + n, 0),
  avg: (...a) => { const n = nums(a); return n.length ? n.reduce((s, x) => s + x, 0) / n.length : NaN; },
  count: (...a) => flat(a).filter((v) => v !== null && v !== undefined && v !== "" && v !== false).length,
  len: (a) => (Array.isArray(a) || typeof a === "string" ? a.length : 0),
  contains: (arr, v) => (Array.isArray(arr) ? arr.includes(v) : String(arr ?? "").includes(String(v))),
  days: (r) => {
    const o = r as { start?: string; end?: string } | null;
    if (!o?.start || !o?.end) return NaN;
    return Math.round((Date.parse(o.end) - Date.parse(o.start)) / 86400000) + 1;
  },
  // score(q) — option score of a select/radio/checkbox answer; resolved via ctx.__scores
  score: () => NaN,
  ef: (k) => efValue(k),
  pct_change: (cur, prev) => { const p = num(prev); return p === 0 ? NaN : ((num(cur) - p) / Math.abs(p)) * 100; },
};

const truthy = (v: Val) => !(v === false || v === null || v === undefined || v === 0 || v === "" || (typeof v === "number" && Number.isNaN(v)));

export type Context = Record<string, unknown> & { __scores?: Record<string, number> };

function lookup(ctx: Context, path: string[]): Val {
  let cur: unknown = ctx;
  for (const seg of path) {
    if (cur === null || typeof cur !== "object") return null;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return null;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur ?? null;
}

function ev(n: Node, ctx: Context): Val {
  switch (n.t) {
    case "num": case "str": case "lit": return n.v;
    case "id": return lookup(ctx, n.path);
    case "un": {
      const a = ev(n.a, ctx);
      return n.op === "!" ? !truthy(a) : n.op === "-" ? -num(a) : num(a);
    }
    case "tern": return truthy(ev(n.c, ctx)) ? ev(n.a, ctx) : ev(n.b, ctx);
    case "call": {
      if (n.fn === "score") {
        const arg = n.args[0];
        if (arg?.t !== "id") throw new FormulaError("score() takes a question key");
        return ctx.__scores?.[arg.path.join(".")] ?? NaN;
      }
      if (n.fn === "if") {
        return truthy(ev(n.args[0], ctx)) ? ev(n.args[1], ctx) : n.args[2] ? ev(n.args[2], ctx) : null;
      }
      return FUNCS[n.fn](...n.args.map((a) => ev(a, ctx)));
    }
    case "bin": {
      if (n.op === "&&") { const a = ev(n.a, ctx); return truthy(a) ? ev(n.b, ctx) : a; }
      if (n.op === "||") { const a = ev(n.a, ctx); return truthy(a) ? a : ev(n.b, ctx); }
      const a = ev(n.a, ctx), b = ev(n.b, ctx);
      switch (n.op) {
        case "+": return typeof a === "string" || typeof b === "string" ? `${a ?? ""}${b ?? ""}` : num(a) + num(b);
        case "-": return num(a) - num(b);
        case "*": return num(a) * num(b);
        case "/": return num(b) === 0 ? NaN : num(a) / num(b);
        case "%": return num(a) % num(b);
        case "^": return num(a) ** num(b);
        case "==": return a === b || (a !== null && b !== null && num(a) === num(b) && !Number.isNaN(num(a)));
        case "!=": return !(a === b || (a !== null && b !== null && num(a) === num(b) && !Number.isNaN(num(a))));
        case "<": return num(a) < num(b);
        case "<=": return num(a) <= num(b);
        case ">": return num(a) > num(b);
        case ">=": return num(a) >= num(b);
      }
    }
  }
  throw new FormulaError("Bad node");
}

export function evaluate(src: string, ctx: Context): Val {
  return ev(parse(src), ctx);
}

export function evaluateNumber(src: string, ctx: Context): number {
  const v = evaluate(src, ctx);
  return num(v);
}

export function isTruthy(v: unknown) { return truthy(v); }

/** Identifiers (root segment) referenced by a formula — used for dependency ordering. */
export function references(src: string): string[] {
  const out = new Set<string>();
  const walk = (n: Node) => {
    switch (n.t) {
      case "id": out.add(n.path[0]); break;
      case "un": walk(n.a); break;
      case "bin": walk(n.a); walk(n.b); break;
      case "tern": walk(n.c); walk(n.a); walk(n.b); break;
      case "call": n.args.forEach(walk); break;
    }
  };
  walk(parse(src));
  return [...out];
}

/** Validate a formula; returns an error message or null. */
export function validate(src: string, known?: Set<string>): string | null {
  try {
    const refs = references(src);
    if (known) {
      const unknown = refs.filter((r) => !known.has(r) && r !== "prev" && r !== "period" && r !== "value" && r !== "vendor");
      if (unknown.length) return `Unknown field(s): ${unknown.join(", ")}`;
    }
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/**
 * Evaluate named formulas that may reference each other, in dependency order.
 * Throws on cycles.
 */
export function evaluateAll(defs: { key: string; expression: string }[], base: Context): Record<string, number> {
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const out: Record<string, number> = {};
  const state = new Map<string, 1 | 2>();
  const ctx: Context = { ...base };
  const visit = (key: string, stack: string[]) => {
    if (state.get(key) === 2) return;
    if (state.get(key) === 1) throw new FormulaError(`Circular formula: ${[...stack, key].join(" -> ")}`);
    state.set(key, 1);
    const d = byKey.get(key)!;
    for (const r of references(d.expression)) if (byKey.has(r) && r !== key) visit(r, [...stack, key]);
    out[key] = evaluateNumber(d.expression, ctx);
    ctx[key] = out[key];
    state.set(key, 2);
  };
  for (const d of defs) visit(d.key, []);
  return out;
}
