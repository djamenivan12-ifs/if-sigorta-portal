import { canServe } from "./environment.ts";
import { consume, derivePassword, verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";
interface Statement { bind(...v: unknown[]): Statement; first<T = unknown>(): Promise<T | null> }
interface Database extends AuthDatabase { prepare(sql: string): Statement; batch(s: Statement[]): Promise<unknown[]> }
interface Env { APP_ENV: string; ENABLE_PREVIEW_AUTH?: string; ENABLE_PREVIEW_ACCOUNTING?: string;
  AUTH_ORIGIN?: string; AUTH_RATE_LIMIT_KEY?: string; DB?: Database }
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
const digest = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));

export async function handleRecovery(request: Request, env: Env): Promise<Reply | null> {
  const path = new URL(request.url).pathname;
  const issue = path.match(/^\/api\/admin\/staff\/([a-zA-Z0-9_-]{1,128})\/recovery$/);
  if (!issue && path !== "/api/auth/recover") return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_AUTH !== "true" ||
      issue && env.ENABLE_PREVIEW_ACCOUNTING !== "true") return fail(404, "not_found");
  if (request.method !== "POST") return fail(405, "method_not_allowed");
  if (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN) return fail(403, "origin_not_allowed");
  const db = env.DB, secret = env.AUTH_RATE_LIMIT_KEY;
  if (!db || !secret || !/^[0-9a-f]{64}$/.test(secret)) return fail(503, "service_unavailable");
  const now = Math.floor(Date.now() / 1000);
  try {
    if (issue) {
      const admin = await verifyStaff(request, db, true);
      if (!admin) return fail(401, "unauthenticated");
      if (admin.role !== "admin") return fail(403, "forbidden");
      const target = await db.prepare("SELECT c.user_id FROM auth_credentials c JOIN auth_identities i ON i.id=c.user_id WHERE c.user_id=? AND i.is_active=1")
        .bind(issue[1]).first();
      if (!target) return fail(404, "not_found");
      if (!await consume(db, secret, "recovery-issue:" + admin.id, 10, now)) return fail(429, "rate_limited");
      const code = random(32), sha = await digest(code);
      await db.batch([
        db.prepare("UPDATE account_recovery_codes SET revoked_at=? WHERE user_id=? AND consumed_at IS NULL AND revoked_at IS NULL").bind(now, issue[1]),
        db.prepare("INSERT INTO account_recovery_codes(token_sha256,user_id,issued_by,issued_at,expires_at) VALUES (?,?,?,?,?)")
          .bind(sha, issue[1], admin.id, now, now + 1800),
      ]);
      return { status: 200, body: { success: true, code, expiresAt: now + 1800 } };
    }
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail(400, "invalid_body");
    if (!await consume(db, secret, "recovery-ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown"), 20, now)) return fail(429, "rate_limited");
    const bytes = await readBytes(request, 1024);
    if (!bytes) return fail(400, "invalid_body");
    let data: Record<string, unknown>;
    try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return fail(400, "invalid_body"); }
    if (!data || typeof data.code !== "string" || !/^[0-9a-f]{64}$/.test(data.code) || typeof data.password !== "string" ||
        new TextEncoder().encode(data.password).length < 12 || new TextEncoder().encode(data.password).length > 128) return fail(400, "invalid_body");
    const sha = await digest(data.code);
    if (!await consume(db, secret, "recovery-code:" + sha, 5, now)) return fail(429, "rate_limited");
    const valid = await db.prepare("SELECT x.user_id FROM account_recovery_codes x JOIN auth_identities i ON i.id=x.user_id " +
      "JOIN auth_credentials c ON c.user_id=x.user_id WHERE x.token_sha256=? AND x.consumed_at IS NULL AND x.revoked_at IS NULL AND x.expires_at>? AND i.is_active=1")
      .bind(sha, now).first();
    if (!valid) return fail(400, "invalid_or_expired_code");
    const salt = random(16), hash = await derivePassword(data.password, salt);
    // The credential update and consumption run in one D1 transaction. A
    // concurrent redemption cannot update the credential after the first one.
    const result = await db.batch([
      db.prepare("UPDATE auth_credentials SET salt_hex=?,hash_hex=?,scheme='scrypt-v1' WHERE user_id=(" +
        "SELECT x.user_id FROM account_recovery_codes x JOIN auth_identities i ON i.id=x.user_id WHERE x.token_sha256=? " +
        "AND x.consumed_at IS NULL AND x.revoked_at IS NULL AND x.expires_at>? AND i.is_active=1) RETURNING user_id")
        .bind(salt, hash, sha, now),
      db.prepare("UPDATE account_recovery_codes SET consumed_at=? WHERE token_sha256=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>? " +
        "AND EXISTS (SELECT 1 FROM auth_identities i JOIN auth_credentials c ON c.user_id=i.id WHERE i.id=account_recovery_codes.user_id AND i.is_active=1)")
        .bind(now, sha, now),
    ]) as { results: unknown[] }[];
    return result[0]?.results?.length ? { status: 200, body: { success: true } } : fail(400, "invalid_or_expired_code");
  } catch { return fail(503, "service_unavailable"); }
}
