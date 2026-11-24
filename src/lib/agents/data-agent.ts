/**
 * Data agent: fills "answered by our systems" questions (and optionally empty vendor questions)
 * from connected systems.
 *
 *  1. Deterministic mappings first (REST endpoint JSON paths, MCP tool calls, agent questions) — no AI needed.
 *  2. Claude with tools for whatever is still missing: it can call configured REST endpoints, explore
 *     GET paths on a connector, ask connected agents, and use MCP servers directly (Claude's MCP connector).
 *  3. Values land in the submission with provenance (connector, request, evidence) and go through
 *     the same review flow as document extraction. Read-only by design.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { allQuestions, type Question, type TemplateDefinition } from "../types";
import { convert } from "../units";
import { aiEnabled } from "./extractor";
import { restCall, McpClient, askAgent } from "../connectors/clients";
import { authFor, type ConnectorConfig } from "../connectors/auth";
import { getPath, interpolateDeep, interpolate, type SyncContext } from "../connectors/template";
import { audit } from "../audit";

const MODEL = "claude-opus-5-5";
type Value = { question_key: string; value: string | number | boolean | null; unit: string | null; confidence: number; source: string; evidence: string; connectorName?: string; owner?: "org" | "vendor" };
type LogEntry = { at: string; connector?: string; action: string; detail?: string; ok: boolean };

function coerce(q: Question, v: unknown, unit?: string | null): unknown {
  if (v === undefined || v === null || v === "") return null;
  if (["number", "slider", "rating", "nps"].includes(q.type)) {
    const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/)?.[0]);
    if (!Number.isFinite(n)) return null;
    return unit && q.unit ? convert(n, unit, q.unit) ?? n : n;
  }
  if (q.type === "boolean") return v === true || /^(true|yes|1)$/i.test(String(v));
  if ((q.type === "select" || q.type === "radio") && q.options) {
    const s = String(v).toLowerCase();
    return q.options.find((o) => o.value.toLowerCase() === s || o.label.toLowerCase() === s)?.value ?? null;
  }
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const FILLABLE = (q: Question) => !["file", "computed", "matrix", "ranking"].includes(q.type);

/**
 * Who may fill what:
 *  - Organization connectors (vendorId null) fill org-answered questions; empty vendor-answered questions
 *    only when a reviewer explicitly asks (includeVendorQuestions).
 *  - Vendor-owned connectors only ever fill VENDOR-answered questions of THEIR vendor's submissions — never
 *    org-answered ones (those must come from the organization's own systems so they can be cross-checked).
 *  - scope "vendor": a run started by the supplier, limited to the supplier's own connectors.
 *  - Values a vendor typed and reviewer corrections are never overwritten.
 */
export type SyncScope = "org" | "vendor";
type MetaEntry = { source?: string };

export function planTargets(def: TemplateDefinition, answers: Record<string, unknown>, meta: Record<string, MetaEntry | undefined>, opts: { scope?: SyncScope; includeVendorQuestions?: boolean }) {
  const scope = opts.scope ?? "org";
  const qs = allQuestions(def).filter((q) => FILLABLE(q) && meta[q.key]?.source !== "reviewer");
  const vendorTyped = (q: Question) => meta[q.key]?.source === "vendor" && !isEmpty(answers[q.key]);
  const vendorQs = qs.filter((q) => q.answeredBy !== "org" && !vendorTyped(q));
  if (scope === "vendor") return { org: [] as Question[], vendor: vendorQs };
  const emptyVendorQs = opts.includeVendorQuestions ? vendorQs.filter((q) => isEmpty(answers[q.key])) : [];
  return { org: [...qs.filter((q) => q.answeredBy === "org"), ...emptyVendorQs], vendor: emptyVendorQs };
}

export async function runDataSync(submissionId: string, opts: { actorId?: string | null; includeVendorQuestions?: boolean; scope?: SyncScope } = {}) {
  const scope = opts.scope ?? "org";
  const sub = await db.submission.findUniqueOrThrow({ where: { id: submissionId }, include: { vendor: true, org: true, campaign: { include: { templateVersion: true } } } });
  const def = sub.campaign.templateVersion.definition as unknown as TemplateDefinition;
  const answers = { ...(sub.answers as Record<string, unknown>) };
  const meta = { ...(sub.answerMeta as Record<string, MetaEntry>) };
  const plan = planTargets(def, answers, meta, { scope, includeVendorQuestions: opts.includeVendorQuestions });
  const targets = [...new Map([...plan.org, ...plan.vendor].map((q) => [q.key, q])).values()];
  const ownerFilter = [
    ...(scope === "org" ? [{ vendorId: null }] : []),
    ...(sub.vendorId && plan.vendor.length ? [{ vendorId: sub.vendorId }] : []),
  ];
  const connectors = !ownerFilter.length ? [] : await db.connector.findMany({ where: { orgId: sub.orgId, status: "ACTIVE", OR: ownerFilter }, include: { endpoints: true } });
  const run = await db.syncRun.create({ data: { orgId: sub.orgId, submissionId: sub.id, mode: "mixed", log: [], values: [] } });
  const log: LogEntry[] = [];
  const L = (e: Omit<LogEntry, "at">) => log.push({ at: new Date().toISOString(), ...e });
  const found = new Map<string, Value>();
  const targetsFor = (c: { vendorId: string | null }) => (c.vendorId ? plan.vendor : plan.org);
  const byField = (ts: Question[], field: string) => ts.find((q) => (q.field ?? q.key) === field || q.key === field);
  const put = (c: { name: string; vendorId: string | null }, v: Value) => found.set(v.question_key, { ...v, connectorName: c.name, owner: c.vendorId ? "vendor" : "org" });

  if (!sub.vendor) { await db.syncRun.update({ where: { id: run.id }, data: { status: "DONE", finishedAt: new Date(), log: [{ at: new Date().toISOString(), action: "skipped", detail: "Public responses have no vendor to look up", ok: true }] } }); return { values: [], log: [], filled: 0 }; }
  const ctx: SyncContext = {
    vendor: { name: sub.vendor.name, code: sub.vendor.code ?? "", id: sub.vendor.id },
    period: { key: sub.periodKey, start: sub.periodStart.toISOString().slice(0, 10), end: sub.periodEnd.toISOString().slice(0, 10) },
    org: { name: sub.org.name },
  };
  if (!targets.length) L({ action: "nothing to fill", detail: scope === "vendor" ? "No supplier questions are left for your systems to fill." : "No questions are marked “answered by our systems”.", ok: true });
  else if (!connectors.length) L({ action: "no connectors", detail: scope === "vendor" ? "Connect your systems in the supplier portal under Connected systems." : "Connect a system under Connected systems.", ok: false });

  // 1) Deterministic mappings
  for (const c of connectors) {
    const cfg = (c.config ?? {}) as ConnectorConfig;
    const ts = targetsFor(c);
    if (!ts.length) continue;
    try {
      if (c.kind === "REST") {
        for (const ep of c.endpoints) {
          const maps = (ep.mappings as { path: string; field: string; unit?: string }[]) ?? [];
          if (!maps.some((m) => byField(ts, m.field))) continue;
          const r = await restCall(c, { method: ep.method, path: ep.path }, ctx);
          L({ connector: c.name, action: `${ep.method} ${r.url}`, detail: `HTTP ${r.status}`, ok: r.ok });
          if (!r.ok) continue;
          for (const m of maps) {
            const q = byField(ts, m.field);
            if (!q || found.has(q.key)) continue;
            const v = coerce(q, getPath(r.data, m.path), m.unit);
            if (v !== null) put(c, { question_key: q.key, value: v as Value["value"], unit: q.unit ?? null, confidence: 0.99, source: `${c.name} · ${ep.name}`, evidence: `${m.path} = ${JSON.stringify(getPath(r.data, m.path))}` });
          }
        }
      } else if (c.kind === "MCP" && cfg.mappings?.some((m) => m.tool && byField(ts, m.field))) {
        const mcp = await new McpClient(c).init();
        const cache = new Map<string, unknown>();
        for (const m of cfg.mappings) {
          const q = byField(ts, m.field);
          if (!q || !m.tool || found.has(q.key)) continue;
          const args = interpolateDeep(m.args ?? {}, ctx);
          const k = m.tool + JSON.stringify(args);
          if (!cache.has(k)) { cache.set(k, await mcp.callTool(m.tool, args)); L({ connector: c.name, action: `MCP tool ${m.tool}`, detail: JSON.stringify(args), ok: true }); }
          const v = coerce(q, getPath(cache.get(k), m.path ?? "$"), m.unit);
          if (v !== null) put(c, { question_key: q.key, value: v as Value["value"], unit: q.unit ?? null, confidence: 0.98, source: `${c.name} · ${m.tool}`, evidence: `${m.path} = ${JSON.stringify(getPath(cache.get(k), m.path ?? "$"))}` });
        }
      } else if (c.kind === "AGENT" && cfg.mappings?.some((m) => m.question && byField(ts, m.field))) {
        for (const m of cfg.mappings) {
          const q = byField(ts, m.field);
          if (!q || !m.question || found.has(q.key)) continue;
          const question = interpolate(m.question, ctx);
          const answer = await askAgent(c, question, { vendor: ctx.vendor, period: ctx.period });
          L({ connector: c.name, action: "asked agent", detail: `${question} → ${answer.slice(0, 160)}`, ok: true });
          const v = coerce(q, answer, m.unit);
          if (v !== null) put(c, { question_key: q.key, value: v as Value["value"], unit: q.unit ?? null, confidence: 0.85, source: `${c.name} (agent)`, evidence: answer.slice(0, 200) });
        }
      }
    } catch (e) {
      L({ connector: c.name, action: "error", detail: (e as Error).message, ok: false });
    }
  }

  // 2) AI agent for anything still missing — separately per owner, so a supplier's systems are never asked org questions.
  const groups = [
    { conns: connectors.filter((c) => !c.vendorId), qs: plan.org },
    { conns: connectors.filter((c) => c.vendorId), qs: plan.vendor },
  ].map((g) => ({ ...g, missing: g.qs.filter((q) => !found.has(q.key)) })).filter((g) => g.conns.length && g.missing.length);
  const missingCount = new Set(groups.flatMap((g) => g.missing.map((q) => q.key))).size;
  if (groups.length && !aiEnabled()) L({ action: "AI agent skipped", detail: `No ANTHROPIC_API_KEY — ${missingCount} question(s) need either a mapping or the AI agent.`, ok: false });
  else for (const g of groups) {
    const missing = g.missing.filter((q) => !found.has(q.key));
    if (!missing.length) continue;
    try {
      for (const v of await aiFill(missing, g.conns, ctx, L)) {
        const q = missing.find((x) => x.key === v.question_key);
        if (!q || v.value === null || v.value === undefined) continue;
        const val = coerce(q, v.value, v.unit);
        const c = g.conns.find((x) => v.source.startsWith(x.name)) ?? g.conns[0];
        if (val !== null) put(c, { ...v, value: val as Value["value"] });
      }
    } catch (e) {
      L({ action: "AI agent error", detail: e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : (e as Error).message, ok: false });
    }
  }

  // 3) Write values with provenance
  const fresh = await db.submission.findUniqueOrThrow({ where: { id: sub.id } });
  const cur = { ...(fresh.answers as Record<string, unknown>) };
  const curMeta = { ...(fresh.answerMeta as Record<string, unknown>) };
  const changes: Prisma.AnswerChangeCreateManyInput[] = [];
  for (const v of found.values()) {
    const m = curMeta[v.question_key] as MetaEntry | undefined;
    if (m?.source === "reviewer") continue;
    if (m?.source === "vendor" && !isEmpty(cur[v.question_key])) continue; // never overwrite what the vendor typed (even mid-sync)
    if (JSON.stringify(cur[v.question_key] ?? null) === JSON.stringify(v.value)) continue;
    changes.push({ submissionId: sub.id, questionKey: v.question_key, oldValue: (cur[v.question_key] ?? null) as Prisma.InputJsonValue, newValue: v.value as Prisma.InputJsonValue, source: "connector", actorId: opts.actorId ?? null });
    cur[v.question_key] = v.value;
    curMeta[v.question_key] = { source: "connector", connector: v.source, connectorName: v.connectorName, owner: v.owner, confidence: v.confidence, evidence: v.evidence };
  }
  // The scheduler auto-syncs org systems once per request (__syncedAt); a supplier's own sync must not suppress that.
  curMeta[scope === "vendor" ? "__vendorSyncedAt" : "__syncedAt"] = { source: "system", at: new Date().toISOString() } as never;
  await db.$transaction([
    db.submission.update({ where: { id: sub.id }, data: { answers: cur as Prisma.InputJsonValue, answerMeta: curMeta as Prisma.InputJsonValue } }),
    db.answerChange.createMany({ data: changes }),
    db.syncRun.update({ where: { id: run.id }, data: { status: log.some((l) => !l.ok) && !found.size ? "FAILED" : "DONE", finishedAt: new Date(), log: log as unknown as Prisma.InputJsonValue, values: [...found.values()] as unknown as Prisma.InputJsonValue, mode: missingCount && aiEnabled() ? "mixed" : "mapping" } }),
  ]);
  await audit(sub.orgId, opts.actorId, "connectors.sync", "Submission", sub.id, { scope, filled: found.size, of: targets.length });
  void import("../webhooks").then((w) => w.fireInBackground(sub.orgId, "connector.sync_completed", { submissionId: sub.id, runId: run.id, vendorId: sub.vendorId, periodKey: sub.periodKey, scope, filled: found.size, of: targets.length })).catch(() => {});
  return { values: [...found.values()], log, filled: changes.length };
}

type Conn = Awaited<ReturnType<typeof db.connector.findMany<{ include: { endpoints: true } }>>>[number];

async function aiFill(missing: Question[], connectors: Conn[], ctx: SyncContext, L: (e: Omit<LogEntry, "at">) => void): Promise<Value[]> {
  const client = new Anthropic();
  const rest = connectors.filter((c) => c.kind === "REST");
  const agents = connectors.filter((c) => c.kind === "AGENT");
  const mcps = connectors.filter((c) => c.kind === "MCP");
  const mcpServers: Anthropic.Beta.BetaRequestMCPServerURLDefinition[] = [];
  for (const [i, c] of mcps.entries()) {
    try {
      const a = await authFor(c);
      mcpServers.push({ type: "url", name: `mcp_${i}`, url: c.baseUrl, ...(a.bearer ? { authorization_token: a.bearer } : {}) });
    } catch (e) { L({ connector: c.name, action: "MCP auth error", detail: (e as Error).message, ok: false }); }
  }
  const tools: Anthropic.Beta.BetaToolUnion[] = [
    {
      name: "submit_values", strict: true,
      description: "Call exactly once at the end with every value you found. Use null for values you could not find.",
      input_schema: { type: "object", additionalProperties: false, required: ["values"], properties: { values: { type: "array", items: { type: "object", additionalProperties: false, required: ["question_key", "value", "unit", "confidence", "source", "evidence"], properties: {
        question_key: { type: "string" }, value: { anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }, { type: "null" }] }, unit: { anyOf: [{ type: "string" }, { type: "null" }] },
        confidence: { type: "number" }, source: { type: "string", description: "Connector name and endpoint/tool used" }, evidence: { type: "string", description: "The exact raw value / snippet you read" } } } } } },
    },
  ];
  if (rest.length) tools.push({
    name: "http_request", strict: true,
    description: "Call a connected REST system. Prefer a configured endpoint_id; otherwise pass a GET path relative to the connector's base URL. {{vendor.code}}, {{period.start}}, {{period.end}} are substituted.",
    input_schema: { type: "object", additionalProperties: false, required: ["connector_id", "endpoint_id", "path", "query"], properties: {
      connector_id: { type: "string", enum: rest.map((c) => c.id) }, endpoint_id: { anyOf: [{ type: "string" }, { type: "null" }] }, path: { anyOf: [{ type: "string" }, { type: "null" }] },
      query: { anyOf: [{ type: "array", items: { type: "object", additionalProperties: false, required: ["name", "value"], properties: { name: { type: "string" }, value: { type: "string" } } } }, { type: "null" }], description: "Query-string parameters" } } },
  });
  if (agents.length) tools.push({
    name: "ask_agent", strict: true, description: "Ask a connected AI agent a question in plain language.",
    input_schema: { type: "object", additionalProperties: false, required: ["connector_id", "question"], properties: { connector_id: { type: "string", enum: agents.map((c) => c.id) }, question: { type: "string" } } },
  });
  mcpServers.forEach((s) => tools.push({ type: "mcp_toolset", mcp_server_name: s.name }));

  const describeConn = (c: Conn) => `- ${c.kind} "${c.name}" (id ${c.id})${(c.config as ConnectorConfig)?.description ? `: ${(c.config as ConnectorConfig).description}` : ""}` +
    (c.kind === "REST" ? `\n  base ${c.baseUrl}\n${c.endpoints.map((e) => `  • endpoint ${e.id}: ${e.method} ${e.path}${e.description ? ` — ${e.description}` : ""}`).join("\n")}` : "") +
    (c.kind === "MCP" ? `\n  available as MCP server mcp_${mcps.indexOf(c)}` : "");
  const system = `You are a data agent for a vendor-rating platform. Find values for the questions below about one supplier and one reporting period by querying the connected systems, then call submit_values once.
Rules: read-only — only fetch data. Use only the listed systems. Match by meaning, not exact names. Report numbers in the unit each question asks for. If a value genuinely isn't available, return null rather than guessing. Keep tool calls efficient.`;
  const user = `Supplier: ${ctx.vendor.name} (code ${ctx.vendor.code || "n/a"})
Period: ${ctx.period.key} (${ctx.period.start} to ${ctx.period.end})

Questions to fill:
${missing.map((q) => `- ${q.key} (${q.type}${q.unit ? `, ${q.unit}` : ""}): ${q.label}${q.sourceHint ? ` [hint: ${q.sourceHint}]` : ""}${q.options ? ` [options: ${q.options.map((o) => o.value).join(", ")}]` : ""}`).join("\n")}

Connected systems:
${connectors.map(describeConn).join("\n")}`;

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: user }];
  const betas = ["server-side-fallback-2026-07-01", ...(mcpServers.length ? ["mcp-client-2025-11-20"] : [])];
  for (let turn = 0; turn < 10; turn++) {
    const resp = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, system, messages, tools, betas, fallbacks: "default",
      output_config: { effort: "medium" },
      ...(mcpServers.length ? { mcp_servers: mcpServers } : {}),
    });
    if (resp.stop_reason === "refusal") throw new Error("The model declined this request.");
    messages.push({ role: "assistant", content: resp.content as Anthropic.Beta.BetaContentBlockParam[] });
    for (const b of resp.content) if (b.type === "mcp_tool_use") L({ connector: mcps[Number(b.server_name.replace("mcp_", ""))]?.name, action: `MCP tool ${b.name}`, detail: JSON.stringify(b.input).slice(0, 200), ok: true });
    const calls = resp.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const submit = calls.find((c) => c.name === "submit_values");
    if (submit) {
      const vals = ((submit.input as { values?: Value[] }).values ?? []).filter((v) => missing.some((q) => q.key === v.question_key));
      L({ action: "AI agent finished", detail: `${vals.filter((v) => v.value !== null).length} of ${missing.length} found`, ok: true });
      return vals;
    }
    if (resp.stop_reason === "pause_turn") continue;
    if (!calls.length) break;
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const call of calls) {
      try {
        let out: unknown;
        if (call.name === "http_request") {
          const i = call.input as { connector_id: string; endpoint_id: string | null; path: string | null; query: { name: string; value: string }[] | null };
          const c = rest.find((x) => x.id === i.connector_id);
          if (!c) throw new Error("Unknown connector");
          const ep = i.endpoint_id ? c.endpoints.find((e) => e.id === i.endpoint_id) : undefined;
          if (!ep && !i.path) throw new Error("Give endpoint_id or path");
          const r = await restCall(c, { method: ep?.method ?? "GET", path: ep?.path ?? i.path!, query: i.query ? Object.fromEntries(i.query.map((x) => [x.name, x.value])) : undefined }, ctx);
          L({ connector: c.name, action: `${ep?.method ?? "GET"} ${r.url}`, detail: `HTTP ${r.status} (agent)`, ok: r.ok });
          out = { status: r.status, data: r.data };
        } else if (call.name === "ask_agent") {
          const i = call.input as { connector_id: string; question: string };
          const c = agents.find((x) => x.id === i.connector_id);
          if (!c) throw new Error("Unknown agent");
          const a = await askAgent(c, i.question, { vendor: ctx.vendor, period: ctx.period });
          L({ connector: c.name, action: "asked agent", detail: `${i.question} → ${a.slice(0, 160)}`, ok: true });
          out = a;
        } else throw new Error(`Unknown tool ${call.name}`);
        results.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(out).slice(0, 20000) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: call.id, content: (e as Error).message, is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  L({ action: "AI agent stopped", detail: "Finished without submitting values", ok: false });
  return [];
}
