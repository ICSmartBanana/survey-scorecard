import crypto from "node:crypto";
import { db } from "../db";
import { decryptJson, encryptJson } from "./crypto";
import { assertPublicUrl } from "./ssrf";

export interface ConnectorConfig {
  description?: string;
  headers?: Record<string, string>;
  apiKeyHeader?: string;        // default x-api-key
  apiKeyQuery?: string;         // send API key as ?param= instead
  tokenUrl?: string;            // OAuth2
  authorizeUrl?: string;        // OAuth2 authorization code
  clientId?: string;
  scopes?: string;
  audience?: string;
  agentProtocol?: "a2a" | "http";
  mappings?: { tool?: string; args?: Record<string, unknown>; question?: string; path?: string; field: string; unit?: string }[];
  toolAllowlist?: string[];
}
export interface ConnectorSecrets { apiKey?: string; token?: string; username?: string; password?: string; clientSecret?: string; accessToken?: string; refreshToken?: string; expiresAt?: number }
type C = { id: string; authType: string; config: unknown; secrets: string | null };

async function tokenRequest(tokenUrl: string, body: Record<string, string>) {
  await assertPublicUrl(tokenUrl);
  const r = await fetch(tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(body), signal: AbortSignal.timeout(10000) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!r.ok || !j.access_token) throw new Error(`OAuth token request failed (${r.status}): ${j.error_description ?? j.error ?? "no access_token"}`);
  return j;
}

async function saveSecrets(id: string, s: ConnectorSecrets) {
  await db.connector.update({ where: { id }, data: { secrets: encryptJson(s) } });
}

/** Returns headers (and query params) that authenticate a request for this connector, refreshing OAuth tokens as needed. */
export async function authFor(c: C): Promise<{ headers: Record<string, string>; query: Record<string, string>; bearer?: string }> {
  const cfg = (c.config ?? {}) as ConnectorConfig;
  const s = decryptJson<ConnectorSecrets>(c.secrets);
  const headers: Record<string, string> = { ...(cfg.headers ?? {}) };
  const query: Record<string, string> = {};
  switch (c.authType) {
    case "API_KEY":
      if (cfg.apiKeyQuery) query[cfg.apiKeyQuery] = s.apiKey ?? "";
      else headers[cfg.apiKeyHeader || "x-api-key"] = s.apiKey ?? "";
      return { headers, query, bearer: s.apiKey };
    case "BEARER":
      headers.authorization = `Bearer ${s.token ?? ""}`;
      return { headers, query, bearer: s.token };
    case "BASIC":
      headers.authorization = `Basic ${Buffer.from(`${s.username ?? ""}:${s.password ?? ""}`).toString("base64")}`;
      return { headers, query };
    case "OAUTH2_CC": {
      if (!s.accessToken || !s.expiresAt || s.expiresAt < Date.now() + 60000) {
        if (!cfg.tokenUrl || !cfg.clientId) throw new Error("OAuth client-credentials needs a token URL and client ID");
        const t = await tokenRequest(cfg.tokenUrl, { grant_type: "client_credentials", client_id: cfg.clientId, client_secret: s.clientSecret ?? "", ...(cfg.scopes ? { scope: cfg.scopes } : {}), ...(cfg.audience ? { audience: cfg.audience } : {}) });
        s.accessToken = t.access_token; s.expiresAt = Date.now() + (t.expires_in ?? 3600) * 1000;
        await saveSecrets(c.id, s);
      }
      headers.authorization = `Bearer ${s.accessToken}`;
      return { headers, query, bearer: s.accessToken };
    }
    case "OAUTH2_AC": {
      if (!s.accessToken) throw new Error("Not connected yet — click “Connect” to authorize this system");
      if (s.expiresAt && s.expiresAt < Date.now() + 60000) {
        if (!s.refreshToken || !cfg.tokenUrl) throw new Error("Access expired — reconnect this system");
        const t = await tokenRequest(cfg.tokenUrl, { grant_type: "refresh_token", refresh_token: s.refreshToken, client_id: cfg.clientId ?? "", client_secret: s.clientSecret ?? "" });
        s.accessToken = t.access_token; s.refreshToken = t.refresh_token ?? s.refreshToken; s.expiresAt = Date.now() + (t.expires_in ?? 3600) * 1000;
        await saveSecrets(c.id, s);
      }
      headers.authorization = `Bearer ${s.accessToken}`;
      return { headers, query, bearer: s.accessToken };
    }
    default:
      return { headers, query };
  }
}

/** OAuth2 authorization-code + PKCE helpers. */
export function pkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  return { verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url"), state: crypto.randomBytes(16).toString("base64url") };
}
export async function exchangeCode(c: C, code: string, verifier: string, redirectUri: string) {
  const cfg = (c.config ?? {}) as ConnectorConfig;
  const s = decryptJson<ConnectorSecrets>(c.secrets);
  const t = await tokenRequest(cfg.tokenUrl!, { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: cfg.clientId ?? "", client_secret: s.clientSecret ?? "", code_verifier: verifier });
  await saveSecrets(c.id, { ...s, accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 });
}
