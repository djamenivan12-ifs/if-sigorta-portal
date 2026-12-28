import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
interface Statement { bind(...v: unknown[]): Statement; first<T = unknown>(): Promise<T | null>; all<T = unknown>(): Promise<{ results: T[] }> }
interface Database extends AuthDatabase { prepare(sql: string): Statement }
interface Env { APP_ENV: string; ENABLE_PREVIEW_AUTH?: string; ENABLE_PREVIEW_STAFF?: string; DB?: Database }
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });

export async function handleInsights(request: Request, env: Env): Promise<Reply | null> {
  const url = new URL(request.url), path = url.pathname;
  const client = path.match(/^\/api\/admin\/clients\/([a-zA-Z0-9_-]{1,128})$/);
  if (!client && !["/api/admin/clients", "/api/admin/insights", "/api/admin/agents/performance"].includes(path)) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_AUTH !== "true" || env.ENABLE_PREVIEW_STAFF !== "true") return fail(404, "not_found");
  if (request.method !== "GET") return fail(405, "method_not_allowed");
  const db = env.DB; if (!db) return fail(503, "service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (!["admin", "agent"].includes(user.role)) return fail(403, "forbidden");
    const scope = user.role === "agent" ? " AND r.assigned_agent_id=?" : "", args = user.role === "agent" ? [user.id] : [];
    if (path === "/api/admin/agents/performance") {
      if (user.role !== "admin") return fail(403, "forbidden");
      const rows = await db.prepare("SELECT a.id,p.display_name,c.email,count(r.id) AS total," +
        "coalesce(sum(r.status='policy_available'),0) AS completed," +
        "coalesce(sum(r.status IN ('payment_review','payment_confirmed','policy_preparation')),0) AS active," +
        "avg(CASE WHEN r.assigned_at IS NOT NULL THEN (julianday(r.assigned_at)-julianday(r.created_at))*1440 END) AS average_claim_minutes " +
        "FROM auth_identities a LEFT JOIN staff_profiles p ON p.user_id=a.id LEFT JOIN auth_credentials c ON c.user_id=a.id " +
        "LEFT JOIN insurance_requests r ON r.assigned_agent_id=a.id WHERE a.role='agent' GROUP BY a.id ORDER BY p.display_name,a.id LIMIT 500").all();
      return { status: 200, body: { success: true, rows: rows.results } };
    }
    if (path === "/api/admin/insights") {
      const period = url.searchParams.get("month");
      if (period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return fail(400, "invalid_period");
      let filter = "", values: unknown[] = [...args];
      if (period) {
        const [year, month] = period.split("-").map(Number);
        if (year < 2020 || year > 2100) return fail(400, "invalid_period");
        filter = " AND r.created_at>=? AND r.created_at<?";
        values = [...args, new Date(Date.UTC(year, month - 1, 1) - 10800000).toISOString(),
          new Date(Date.UTC(year, month, 1) - 10800000).toISOString()];
      }
      const rows = await db.prepare("SELECT r.status,r.source,count(*) AS total FROM insurance_requests r WHERE 1=1" +
        scope + filter + " GROUP BY r.status,r.source ORDER BY r.status,r.source").bind(...values).all();
      return { status: 200, body: { success: true, rows: rows.results } };
    }
    const clientScope = user.role === "agent" ? " AND EXISTS (SELECT 1 FROM insurance_requests r WHERE r.client_id=c.id AND r.assigned_agent_id=?)" : "";
    const fields = "c.id,c.first_name,c.last_name,c.nationality,c.whatsapp_country_code,c.whatsapp_number";
    if (client) {
      const row = await db.prepare("SELECT " + fields + " FROM clients c WHERE c.id=?" + clientScope).bind(client[1], ...args).first();
      if (!row) return fail(404, "not_found");
      const requests = await db.prepare("SELECT r.id,r.request_code,r.status,r.created_at FROM insurance_requests r WHERE r.client_id=?" +
        scope + " ORDER BY r.created_at DESC,r.id DESC LIMIT 100").bind(client[1], ...args).all();
      return { status: 200, body: { success: true, client: row, requests: requests.results } };
    }
    const offset = url.searchParams.get("offset") ?? "0", q = (url.searchParams.get("q") ?? "").trim();
    if (!/^\d{1,6}$/.test(offset) || q.length > 100) return fail(400, "invalid_filter");
    const search = q ? " AND (instr(lower(c.first_name),lower(?))>0 OR instr(lower(c.last_name),lower(?))>0 OR instr(c.whatsapp_number,?)>0)" : "";
    const rows = await db.prepare("SELECT " + fields + " FROM clients c WHERE 1=1" + clientScope + search +
      " ORDER BY c.last_name,c.first_name,c.id LIMIT 51 OFFSET ?").bind(...args, ...(q ? [q, q, q] : []), Number(offset)).all();
    return { status: 200, body: { success: true, rows: rows.results.slice(0, 50), more: rows.results.length > 50 } };
  } catch { return fail(503, "service_unavailable"); }
}
