import { canServe } from "./environment.ts";
import { scrypt, timingSafeEqual } from "node:crypto";

export interface AuthStatement {
  bind(...values: unknown[]): AuthStatement;
  first<T = unknown>(): Promise<T | null>;
}
export interface AuthDatabase {
  prepare(sql: string): AuthStatement;
}
export interface AuthEnv {
  APP_ENV: string;
  ENABLE_PREVIEW_AUTH?: string;
  AUTH_ORIGIN?: string;
  AUTH_RATE_LIMIT_KEY?: string;
  DB?: AuthDatabase;
}
export type StaffRole = "admin" | "agent" | "partner";
export type VerifiedStaff = { id: string; role: StaffRole };
type Credential = { user_id: string; salt_hex: string; hash_hex: string; scheme: string };
type Reply = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };

const encoder = new TextEncoder();
const cookieName = "__Host-if_session";
const cookieOptions = "; Path=/; Secure; HttpOnly; SameSite=Strict";
const sessionSeconds = 8 * 60 * 60;
const windowSeconds = 600;
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const bytes = (value: string) => Uint8Array.from(value.match(/../g) ?? [], x => parseInt(x, 16));
const digest = async (token: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))));

export function sessionToken(request: Request, allowCookie = false): string | null {
  const authorization = request.headers.get("authorization");
  if (authorization !== null) {
    const match = /^Bearer ([0-9a-f]{64})$/.exec(authorization);
    return match?.[1] ?? null;
  }
  if (!allowCookie) return null;
  const cookies = (request.headers.get("cookie") ?? "").split(";").map(x => x.trim())
    .filter(x => x.startsWith(cookieName + "="));
  if (cookies.length !== 1) return null;
  const value = cookies[0].slice(cookieName.length + 1);
  return /^[0-9a-f]{64}$/.test(value) ? value : null;
}

export async function verifyStaff(request: Request, db: AuthDatabase, allowCookie = false): Promise<VerifiedStaff | null> {
  const token = sessionToken(request, allowCookie);
  if (!token) return null;
  const now = Math.floor(Date.now() / 1000);
  const identity = await db.prepare(
    "SELECT i.id, i.role FROM auth_sessions s JOIN auth_identities i ON i.id = s.user_id " +
    "WHERE s.token_sha256 = ? AND s.issued_at <= ? AND s.expires_at > ? " +
    "AND s.revoked_at IS NULL AND i.is_active = 1"
  ).bind(await digest(token), now, now).first<VerifiedStaff>();
  return identity && typeof identity.id === "string" &&
    ["admin", "agent", "partner"].includes(identity.role) ? identity : null;
}

// scrypt-v1 uses a unique 16-byte salt and a 32-byte derived key.
export async function derivePassword(password: string, saltHex: string): Promise<string> {
  if (!/^[0-9a-f]{32}$/.test(saltHex) || encoder.encode(password).length > 128) throw new Error("invalid_credentials");
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, bytes(saltHex), 32, { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 },
      (error, result) => error ? reject(error) : resolve(result));
  });
  return key.toString("hex");
}

export async function rateKey(secret: string, label: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(label))));
}

export async function consume(db: AuthDatabase, secret: string, label: string, limit: number, now: number): Promise<boolean> {
  const window = Math.floor(now / windowSeconds) * windowSeconds;
  const row = await db.prepare(
    "INSERT INTO auth_rate_limits(key_hash, window_start, hits) VALUES (?, ?, 1) " +
    "ON CONFLICT(key_hash) DO UPDATE SET window_start = excluded.window_start, " +
    "hits = CASE WHEN auth_rate_limits.window_start = excluded.window_start THEN auth_rate_limits.hits + 1 ELSE 1 END " +
    "WHERE auth_rate_limits.window_start <> excluded.window_start OR auth_rate_limits.hits < ? RETURNING hits"
  ).bind(await rateKey(secret, label), window, limit).first<{ hits: number }>();
  return row !== null;
}

async function readLogin(request: Request): Promise<{ email: string; password: string } | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 2048) { await reader.cancel(); return null; }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const { email, password } = data as Record<string, unknown>;
    if (typeof email !== "string" || typeof password !== "string") return null;
    const normalized = email.trim().toLowerCase();
    if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ||
        !password.length || encoder.encode(password).length > 128) return null;
    return { email: normalized, password };
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function handleAuth(request: Request, env: AuthEnv): Promise<Reply | null> {
  const path = new URL(request.url).pathname;
  if (!["/api/auth/login", "/api/auth/logout", "/api/auth/session"].includes(path)) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_AUTH !== "true") {
    return { status: 404, body: { error: "not_found" } };
  }
  const method = path === "/api/auth/session" ? "GET" : "POST";
  if (request.method !== method) return { status: 405, body: { error: "method_not_allowed" }, headers: { allow: method + ", OPTIONS" } };
  if (!env.DB || !env.AUTH_ORIGIN || !env.AUTH_RATE_LIMIT_KEY || !/^[0-9a-f]{64}$/.test(env.AUTH_RATE_LIMIT_KEY)) {
    return { status: 503, body: { error: "service_unavailable" } };
  }
  // Browser mutations require the exact preview origin, including login.
  if (method === "POST" && request.headers.get("origin") !== env.AUTH_ORIGIN) {
    return { status: 403, body: { error: "origin_not_allowed" } };
  }
  try {
    if (path === "/api/auth/session") {
      const identity = await verifyStaff(request, env.DB, true);
      return identity ? { status: 200, body: { success: true, user: identity } } :
        { status: 401, body: { error: "unauthenticated" } };
    }
    if (path === "/api/auth/logout") {
      const token = sessionToken(request, true);
      if (token) {
        await env.DB.prepare("UPDATE auth_sessions SET revoked_at = max(issued_at, ?) WHERE token_sha256 = ? AND revoked_at IS NULL")
          .bind(Math.floor(Date.now() / 1000), await digest(token)).first();
      }
      return { status: 200, body: { success: true }, headers: { "set-cookie": cookieName + "=; Max-Age=0" + cookieOptions } };
    }
    const now = Math.floor(Date.now() / 1000);
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const limited = (): Reply => ({ status: 429, body: { error: "rate_limited" }, headers: { "retry-after": String(windowSeconds - now % windowSeconds) } });
    if (!await consume(env.DB, env.AUTH_RATE_LIMIT_KEY, "ip:" + ip, 30, now)) return limited();
    const login = await readLogin(request);
    if (!login) return { status: 400, body: { error: "invalid_body" } };
    if (!await consume(env.DB, env.AUTH_RATE_LIMIT_KEY, "email:" + login.email, 5, now)) return limited();
    const credential = await env.DB.prepare(
      "SELECT c.user_id, c.salt_hex, c.hash_hex, c.scheme FROM auth_credentials c " +
      "JOIN auth_identities i ON i.id = c.user_id WHERE c.email = ? AND i.is_active = 1"
    ).bind(login.email).first<Credential>();
    const validFormat = credential?.scheme === "scrypt-v1" &&
      /^[0-9a-f]{32}$/.test(credential.salt_hex) && /^[0-9a-f]{64}$/.test(credential.hash_hex);
    const candidate = await derivePassword(login.password, validFormat ? credential!.salt_hex : "0".repeat(32));
    const matches = timingSafeEqual(bytes(candidate), bytes(validFormat ? credential!.hash_hex : "0".repeat(64)));
    if (!validFormat || !matches || !credential) return { status: 401, body: { error: "invalid_credentials" } };
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    // Recheck the credential and activation atomically before issuing a session.
    const issued = await env.DB.prepare(
      "INSERT INTO auth_sessions(token_sha256, user_id, issued_at, expires_at) " +
      "SELECT ?, c.user_id, ?, ? FROM auth_credentials c JOIN auth_identities i ON i.id = c.user_id " +
      "WHERE c.user_id = ? AND c.hash_hex = ? AND c.salt_hex = ? AND c.scheme = 'scrypt-v1' AND i.is_active = 1 " +
      "RETURNING token_sha256"
    ).bind(await digest(token), now, now + sessionSeconds, credential.user_id, credential.hash_hex, credential.salt_hex)
      .first<{ token_sha256: string }>();
    if (!issued) return { status: 401, body: { error: "invalid_credentials" } };
    return { status: 200, body: { success: true }, headers: { "set-cookie": cookieName + "=" + token + "; Max-Age=" + sessionSeconds + cookieOptions } };
  } catch {
    return { status: 503, body: { error: "service_unavailable" } };
  }
}
