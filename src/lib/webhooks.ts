/**
 * Outgoing webhooks. POST JSON {event, occurredAt, data} to each subscribed URL with
 *   X-Assay-Signature: sha256=<hex HMAC-SHA256 of the raw body, keyed by the webhook secret>
 * Deliveries have a 5 s timeout, are SSRF-guarded and never throw into callers.
 */
import crypto from "node:crypto";
import { after } from "next/server";
import { db } from "./db";
import { assertPublicUrl } from "./connectors/ssrf";

export const WEBHOOK_EVENTS = [
  "submission.submitted",
  "submission.approved",
  "submission.changes_requested",
  "score.updated",
  "connector.sync_completed",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
export const EVENT_LABELS: Record<WebhookEvent, string> = {
  "submission.submitted": "Survey submitted",
  "submission.approved": "Submission approved",
  "submission.changes_requested": "Changes requested",
  "score.updated": "Vendor score updated",
  "connector.sync_completed": "Connected-systems sync completed",
};
export const SIGNATURE_HEADER = "X-Assay-Signature";
const TIMEOUT_MS = 5000;

export const newSecret = () => `whsec_${crypto.randomBytes(24).toString("base64url")}`;

export function sign(secret: string, rawBody: string): string {
  return "sha256=" + crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/** Constant-time check, for receivers (and tests). */
export function verifySignature(secret: string, rawBody: string, header: string | null | undefined): boolean {
  if (!header) return false;
  const a = Buffer.from(sign(secret, rawBody));
  const b = Buffer.from(header.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function buildBody(event: string, data: unknown, now = new Date()): string {
  return JSON.stringify({ event, occurredAt: now.toISOString(), data });
}

/** Events stored on a webhook (JSON) -> known event names. */
export function parseEvents(raw: unknown): WebhookEvent[] {
  return Array.isArray(raw) ? raw.filter((e): e is WebhookEvent => (WEBHOOK_EVENTS as readonly string[]).includes(e as string)) : [];
}

type Hook = { id: string; url: string; secret: string };

/** Deliver once and record the outcome on the webhook. Never throws. */
export async function deliver(hook: Hook, event: string, data: unknown): Promise<{ ok: boolean; status: number | null; error: string | null }> {
  let status: number | null = null;
  let error: string | null = null;
  try {
    const url = await assertPublicUrl(hook.url);
    const body = buildBody(event, data);
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "Assay-Webhooks/1", [SIGNATURE_HEADER]: sign(hook.secret, body), "X-Assay-Event": event },
      body,
      redirect: "manual", // a redirect could point at a private address
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = res.status;
    if (res.status < 200 || res.status >= 300) error = `HTTP ${res.status}`;
    await res.body?.cancel().catch(() => {});
  } catch (e) {
    const err = e as Error;
    error = err.name === "TimeoutError" || err.name === "AbortError" ? `Timed out after ${TIMEOUT_MS / 1000}s` : (err.message || String(e)).slice(0, 300);
  }
  try {
    await db.webhook.update({ where: { id: hook.id }, data: { lastDeliveryAt: new Date(), lastStatus: status, lastError: error } });
  } catch { /* webhook deleted meanwhile */ }
  return { ok: !error, status, error };
}

/** Send `event` to every active webhook of the org subscribed to it. Never throws. */
export async function fire(orgId: string, event: WebhookEvent, data: unknown): Promise<void> {
  try {
    const hooks = await db.webhook.findMany({ where: { orgId, active: true } });
    await Promise.all(hooks.filter((h) => parseEvents(h.events).includes(event)).map((h) => deliver(h, event, data)));
  } catch (e) {
    console.error(`[webhooks] ${event} for org ${orgId} failed:`, (e as Error).message);
  }
}

/** Fire after the response is sent (next/server `after`); outside a request (worker/scripts) it just runs detached. */
export function fireInBackground(orgId: string, event: WebhookEvent, data: unknown): void {
  try {
    after(() => fire(orgId, event, data));
  } catch {
    void fire(orgId, event, data);
  }
}
