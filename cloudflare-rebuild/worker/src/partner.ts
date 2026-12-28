import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";
import { quoteAge } from "./quote.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface Database extends AuthDatabase { prepare(sql: string): Statement }
interface Env { APP_ENV: string; ENABLE_PREVIEW_STAFF?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string; DB?: Database }
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });

export async function handlePartner(request: Request, env: Env): Promise<Reply | null> {
  const path = new URL(request.url).pathname;
  if (!["/api/partner/draft", "/api/partner/prices", "/api/partner/insurance/price"].includes(path)) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_AUTH !== "true" || env.ENABLE_PREVIEW_STAFF !== "true") return fail(404, "not_found");
  const method = path.endsWith("/draft") ? ["GET", "PUT"] : path.endsWith("/prices") ? ["GET"] : ["POST"];
  if (!method.includes(request.method)) return fail(405, "method_not_allowed");
  if (request.method !== "GET" && (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN)) return fail(403, "origin_not_allowed");
  const db = env.DB;
  if (!db) return fail(503, "service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (user.role !== "partner") return fail(403, "forbidden");
    const partner = await db.prepare("SELECT id FROM partners WHERE auth_user_id=? AND is_active=1").bind(user.id).first<{ id: string }>();
    if (!partner) return fail(403, "forbidden");
    if (path === "/api/partner/prices") {
      const prices = await db.prepare("SELECT minimum_age,maximum_age,one_year_price_minor,two_year_price_minor " +
        "FROM partner_price_ranges WHERE partner_id=? AND is_active=1 ORDER BY minimum_age")
        .bind(partner.id).all();
      return { status: 200, body: { success: true, prices: prices.results } };
    }
    const now = Math.floor(Date.now() / 1000);
    if (request.method === "GET") {
      const draft = await db.prepare("SELECT payload,version,expires_at FROM partner_request_drafts WHERE partner_id=? AND expires_at>?")
        .bind(partner.id, now).first<{ payload: string; version: number; expires_at: number }>();
      return { status: 200, body: { success: true, draft: draft ? { ...draft, payload: JSON.parse(draft.payload) } : null } };
    }
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail(400, "invalid_body");
    const bytes = await readBytes(request, 34000);
    if (!bytes) return fail(400, "invalid_body");
    let body: Record<string, unknown>;
    try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return fail(400, "invalid_body"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "invalid_body");
    if (path.endsWith("/price")) {
      const age = typeof body.birthDate === "string" ? quoteAge(body.birthDate) : null;
      if (age === null || (body.duration !== 1 && body.duration !== 2)) return fail(400, "invalid_body");
      const rows = await db.prepare("SELECT one_year_price_minor,two_year_price_minor FROM partner_price_ranges WHERE partner_id=? AND is_active=1 AND minimum_age<=? AND maximum_age>=? LIMIT 2")
        .bind(partner.id, age, age).all<{ one_year_price_minor: number; two_year_price_minor: number }>();
      const row = rows.results.length === 1 ? rows.results[0] : null;
      return { status: 200, body: { success: true, available: !!row, age, duration: body.duration,
        price: row ? (body.duration === 1 ? row.one_year_price_minor : row.two_year_price_minor) / 100 : null } };
    }
    const version = body.version, payload = body.payload;
    if (!Number.isSafeInteger(version) || (version as number) < 0 || (version as number) > 2147483646 ||
        !payload || typeof payload !== "object" || Array.isArray(payload)) return fail(400, "invalid_body");
    const json = JSON.stringify(payload);
    if (new TextEncoder().encode(json).length > 32768) return fail(400, "invalid_body");
    const expires = now + 7 * 86400;
    const saved = version === 0
      ? await db.prepare("INSERT INTO partner_request_drafts(partner_id,payload,version,expires_at) VALUES (?,?,1,?) " +
        "ON CONFLICT(partner_id) DO UPDATE SET payload=excluded.payload,version=1,expires_at=excluded.expires_at " +
        "WHERE partner_request_drafts.expires_at<=? RETURNING version").bind(partner.id, json, expires, now).first<{ version: number }>()
      : await db.prepare("UPDATE partner_request_drafts SET payload=?,version=version+1,expires_at=? WHERE partner_id=? AND version=? AND expires_at>? RETURNING version")
        .bind(json, expires, partner.id, version, now).first<{ version: number }>();
    return saved ? { status: 200, body: { success: true, version: saved.version } } : fail(409, "draft_changed");
  } catch { return fail(503, "service_unavailable"); }
}
