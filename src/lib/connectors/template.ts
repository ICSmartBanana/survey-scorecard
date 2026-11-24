/** {{vendor.code}}-style interpolation and dotted-path lookup used by connector mappings. */
export type SyncContext = { vendor: { name: string; code: string; id: string }; period: { key: string; start: string; end: string }; org: { name: string } };

export function interpolate(s: string, ctx: SyncContext, encode = false): string {
  return s.replace(/\{\{\s*([a-z]+)\.([a-z]+)\s*\}\}/gi, (_, a: string, b: string) => {
    const v = (ctx as unknown as Record<string, Record<string, string>>)[a]?.[b] ?? "";
    return encode ? encodeURIComponent(v) : v;
  });
}

export function interpolateDeep<T>(v: T, ctx: SyncContext): T {
  if (typeof v === "string") return interpolate(v, ctx) as T;
  if (Array.isArray(v)) return v.map((x) => interpolateDeep(x, ctx)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, interpolateDeep(x, ctx)])) as T;
  return v;
}

/** get(obj, "data.parts[0].accepted") — no prototype access. */
export function getPath(obj: unknown, path: string): unknown {
  if (!path || path === "$") return obj;
  let cur: unknown = obj;
  for (const seg of path.replace(/^\$\.?/, "").split(/\.|\[(\d+)\]/).filter((x) => x !== undefined && x !== "")) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}
