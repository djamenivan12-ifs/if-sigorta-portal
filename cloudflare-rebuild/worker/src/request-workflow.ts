import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface Database extends AuthDatabase { prepare(sql: string): Statement }
interface Env { APP_ENV: string; ENABLE_PREVIEW_STAFF?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string; DB?: Database }
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
function istanbulToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (name: string) => parts.find(p => p.type === name)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day");
}
export async function handleWorkflow(request: Request, env: Env): Promise<Reply | null> {
  const match = new URL(request.url).pathname.match(/^\/api\/admin\/requests\/([a-zA-Z0-9_-]{1,128})\/(status|insurance-options)$/);
  if (!match) return null;
  const [, id, route] = match;
  if (route === "status" && !["POST", "PATCH"].includes(request.method) || route === "insurance-options" && request.method !== "GET") return null;
  // Payment decisions are handled by the payment workflow.
  let body: Record<string, unknown> = {};
  if (route === "status") {
    const bytes = await readBytes(request.clone(), 20000);
    if (!bytes) return fail(400, "invalid_body");
    try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return fail(400, "invalid_body"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "invalid_body");
    if (body.action === "confirm_payment" || body.action === "reject_payment") return null;
  }
  if (!canServe(env) || env.ENABLE_PREVIEW_STAFF !== "true" || env.ENABLE_PREVIEW_AUTH !== "true") return fail(404, "not_found");
  if (route === "status") {
    if (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN) return fail(403, "origin_not_allowed");
  }
  const db = env.DB;
  if (!db) return fail(503, "service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (!["admin", "agent"].includes(user.role)) return fail(403, "forbidden");
    const r = await db.prepare("SELECT id,status,assigned_agent_id,calculated_age,insurance_duration_years FROM insurance_requests WHERE id=?")
      .bind(id).first<{ id: string; status: string; assigned_agent_id: string | null; calculated_age: number; insurance_duration_years: number }>();
    if (!r) return fail(404, "not_found");
    if (user.role === "agent" && r.assigned_agent_id !== user.id) return fail(403, "forbidden");
    const today = istanbulToday();
    if (route === "insurance-options") {
      if (r.status !== "payment_confirmed") return fail(409, "invalid_status");
      const rows = await db.prepare(
        "SELECT c.id,c.name,t.id AS rate_id,t.real_cost_minor FROM insurance_companies c JOIN insurance_cost_rates t ON t.insurance_company_id=c.id " +
        "WHERE c.is_active=1 AND t.is_active=1 AND t.duration_years=? AND t.min_age<=? AND t.max_age>=? AND t.effective_from<=? " +
        "AND NOT EXISTS (SELECT 1 FROM insurance_cost_rates newer WHERE newer.insurance_company_id=c.id AND newer.is_active=1 " +
        "AND newer.duration_years=t.duration_years AND newer.min_age<=? AND newer.max_age>=? AND newer.effective_from<=? " +
        "AND (newer.effective_from>t.effective_from OR (newer.effective_from=t.effective_from AND newer.created_at>t.created_at))) ORDER BY c.name"
      ).bind(r.insurance_duration_years, r.calculated_age, r.calculated_age, today, r.calculated_age, r.calculated_age, today).all();
      return { status: 200, body: { success: true, options: rows.results } };
    }
    if (body.action !== "start_policy" && body.action !== "cancel_request") return fail(400, "invalid_action");
    const authorized = " AND EXISTS (SELECT 1 FROM auth_identities a WHERE a.id=? AND a.is_active=1 " +
      "AND (a.role='admin' OR (a.role='agent' AND insurance_requests.assigned_agent_id=a.id)))";
    let updated: { id: string } | null;
    if (body.action === "cancel_request") {
      if (["policy_available", "cancelled"].includes(r.status)) return fail(409, "invalid_status");
      updated = await db.prepare("UPDATE insurance_requests SET status='cancelled',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') " +
        "WHERE id=? AND status=?" + authorized + " RETURNING id").bind(id, r.status, user.id).first<{ id: string }>();
    } else {
      const company = typeof body.insuranceCompanyId === "string" ? body.insuranceCompanyId : "";
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(company)) return fail(400, "invalid_company");
      if (r.status !== "payment_confirmed") return fail(409, "invalid_status");
      const rate = await db.prepare("SELECT t.id,t.real_cost_minor FROM insurance_cost_rates t JOIN insurance_companies c ON c.id=t.insurance_company_id " +
        "WHERE c.id=? AND c.is_active=1 AND t.is_active=1 AND t.duration_years=? AND t.min_age<=? AND t.max_age>=? " +
        "AND t.effective_from<=? ORDER BY t.effective_from DESC,t.created_at DESC LIMIT 1")
        .bind(company, r.insurance_duration_years, r.calculated_age, r.calculated_age, today).first<{ id: string; real_cost_minor: number }>();
      if (!rate) return fail(409, "cost_rate_unavailable");
      updated = await db.prepare("UPDATE insurance_requests SET status='policy_preparation',insurance_company_id=?,insurance_cost_rate_id=?," +
        "actual_insurance_cost_minor=?,insurance_company_selected_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),insurance_company_selected_by=?," +
        "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='payment_confirmed' " +
        "AND EXISTS (SELECT 1 FROM insurance_cost_rates t JOIN insurance_companies c ON c.id=t.insurance_company_id " +
        "WHERE t.id=? AND c.id=? AND c.is_active=1 AND t.is_active=1 AND t.real_cost_minor=? AND t.effective_from<=? " +
        "AND t.duration_years=insurance_requests.insurance_duration_years AND t.min_age<=insurance_requests.calculated_age AND t.max_age>=insurance_requests.calculated_age)" +
        authorized + " RETURNING id").bind(company, rate.id, rate.real_cost_minor, user.id, id, rate.id, company, rate.real_cost_minor, today, user.id).first<{ id: string }>();
    }
    if (!updated) return fail(409, "request_changed");
    try {
      await db.prepare("INSERT INTO request_activity(id,request_id,actor_id,action) VALUES (?,?,?,?)")
        .bind(crypto.randomUUID(), id, user.id, body.action === "cancel_request" ? "request_cancelled" : "policy_preparation_started").first();
    } catch { /* Keep the completed state transition. */ }
    return { status: 200, body: { success: true, action: body.action, status: body.action === "cancel_request" ? "cancelled" : "policy_preparation" } };
  } catch (error) {
    if(error instanceof Error && error.message.includes("if_auto_reserved")) return fail(409,"if_auto_reserved");
    return fail(503, "service_unavailable");
  }
}
