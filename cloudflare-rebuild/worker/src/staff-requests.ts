import { verifyStaff, type AuthDatabase, type VerifiedStaff } from "./auth.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface Database extends AuthDatabase { prepare(sql: string): Statement }
interface Env { APP_ENV: string; ENABLE_PREVIEW_STAFF?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string; DB?: Database }
type Reply = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };
type Assignment = { id: string; request_code: string; assigned_agent_id: string | null; status: string };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const claimable = "('waiting_payment','payment_review','payment_confirmed','policy_preparation')";

async function smallBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, value = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 1024) { await reader.cancel(); return null; }
      value += decoder.decode(part.value, { stream: true });
    }
    return value + decoder.decode();
  } catch { return null; }
  finally { reader.releaseLock(); }
}

function scope(user: VerifiedStaff, partner: boolean): { sql: string; values: string[] } {
  if (partner) return { sql: " AND r.source='partner' AND EXISTS (SELECT 1 FROM partners p WHERE p.id=r.partner_id AND p.auth_user_id=? AND p.is_active=1)", values: [user.id] };
  if (user.role === "agent") return { sql: " AND (r.assigned_agent_id IS NULL OR r.assigned_agent_id=?)", values: [user.id] };
  return { sql: "", values: [] };
}

export async function handleStaffRequests(request: Request, env: Env): Promise<Reply | null> {
  const url = new URL(request.url), path = url.pathname;
  const partner = path === "/api/partner/requests" || /^\/api\/partner\/requests\/[^/]+$/.test(path);
  const admin = path === "/api/admin/requests" || /^\/api\/admin\/requests\/[^/]+(?:\/(?:claim|assign))?$/.test(path);
  if (!partner && !admin) return null;
  if (env.APP_ENV !== "preview" || env.ENABLE_PREVIEW_STAFF !== "true" || env.ENABLE_PREVIEW_AUTH !== "true") return fail(404, "not_found");
  const db = env.DB;
  if (!db) return fail(503, "service_unavailable");
  const match = path.match(/^\/api\/(?:admin|partner)\/requests\/([^/]+)(?:\/(claim|assign))?$/);
  const id = match?.[1], action = match?.[2];
  if (id && !idPattern.test(id)) return fail(400, "invalid_id");
  const method = action === "claim" ? "POST" : action === "assign" ? "PATCH" : "GET";
  if (request.method !== method) return { ...fail(405, "method_not_allowed"), headers: { allow: method + ", OPTIONS" } };
  if (method !== "GET" && (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN)) return fail(403, "origin_not_allowed");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (partner ? user.role !== "partner" : !["admin", "agent"].includes(user.role)) return fail(403, "forbidden");
    if (partner) {
      const profile = await db.prepare("SELECT id FROM partners WHERE auth_user_id=? AND is_active=1").bind(user.id).first();
      if (!profile) return fail(403, "forbidden");
    }
    if (action) {
      if (action === "assign" && user.role !== "admin") return fail(403, "forbidden");
      const current = await db.prepare("SELECT id,request_code,assigned_agent_id,status FROM insurance_requests WHERE id=?")
        .bind(id).first<Assignment>();
      if (!current) return fail(404, "not_found");
      let target: string | null = user.id;
      if (action === "assign") {
        if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail(400, "invalid_body");
        const text = await smallBody(request);
        if (!text) return fail(400, "invalid_body");
        let body: Record<string, unknown>;
        try { body = JSON.parse(text); } catch { return fail(400, "invalid_body"); }
        if (!body || typeof body !== "object" || Array.isArray(body) || !("agentId" in body) ||
            (body.agentId !== null && (typeof body.agentId !== "string" || !idPattern.test(body.agentId)))) return fail(400, "invalid_body");
        target = body.agentId as string | null;
        if (target && !await db.prepare("SELECT id FROM auth_identities WHERE id=? AND is_active=1 AND role IN ('admin','agent')").bind(target).first()) {
          return fail(404, "agent_not_found");
        }
      } else {
        if (!["waiting_payment", "payment_review", "payment_confirmed", "policy_preparation"].includes(current.status)) return fail(409, "invalid_status");
        if (current.assigned_agent_id && current.assigned_agent_id !== user.id) return fail(409, "already_claimed");
      }
      if (current.assigned_agent_id === target) return { status: 200, body: { success: true, unchanged: true, requestId: id, agentId: target } };
      const updated = await db.prepare(
        "UPDATE insurance_requests SET assigned_agent_id=?,assigned_at=CASE WHEN ? IS NULL THEN NULL ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END," +
        "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND assigned_agent_id IS ? " +
        (action === "claim" ? "AND status IN " + claimable + " " : "") +
        "AND (? IS NULL OR EXISTS (SELECT 1 FROM auth_identities WHERE id=? AND is_active=1 AND role IN ('admin','agent'))) RETURNING id"
      ).bind(target, target, id, current.assigned_agent_id, target, target).first();
      if (!updated) return fail(409, "assignment_changed");
      try {
        await db.prepare("INSERT INTO request_activity(id,request_id,actor_id,action) VALUES (?,?,?,?)")
          .bind(crypto.randomUUID(), id, user.id, action === "claim" ? "request_claimed" : "request_assigned").first();
      } catch { /* An audit failure cannot reverse the completed assignment. */ }
      return { status: 200, body: { success: true, requestId: id, agentId: target, unchanged: false } };
    }
    const access = scope(user, partner);
    const base = " FROM insurance_requests r JOIN clients c ON c.id=r.client_id WHERE 1=1" + access.sql;
    if (id) {
        const row = await db.prepare("SELECT r.id,r.client_id,r.request_code,r.status,r.source,r.calculated_age,r.calculated_price_minor," +
        "r.insurance_duration_years,r.has_kimlik,r.insurance_start_date,r.assigned_agent_id,r.created_at,r.updated_at,r.policy_start_date,r.policy_end_date," +
        "c.first_name,c.last_name,c.birth_date,c.nationality,c.whatsapp_country_code,c.whatsapp_number," +
        "c.street,c.building_number,c.apartment_number" + base + " AND r.id=?")
        .bind(...access.values, id).first();
      if (!row) return fail(404, "not_found");
      const docs = await db.prepare("SELECT id,document_type,original_file_name,mime_type,file_size FROM uploaded_documents WHERE request_id=?")
        .bind(id).all();
      const payment = await db.prepare("SELECT id,payment_method,status,submitted_at,verified_at,rejection_reason FROM payments WHERE request_id=?")
        .bind(id).first();
      return { status: 200, body: { success: true, request: row, documents: docs.results, payment } };
    }
    const rawLimit = url.searchParams.get("limit") ?? "25", rawOffset = url.searchParams.get("offset") ?? "0";
    if (!/^\d{1,2}$/.test(rawLimit) || !/^\d{1,6}$/.test(rawOffset)) return fail(400, "invalid_pagination");
    const limit = Number(rawLimit), offset = Number(rawOffset);
    if (limit < 1 || limit > 50) return fail(400, "invalid_pagination");
    const q = (url.searchParams.get("q") ?? "").trim();
    if (q.length > 100) return fail(400, "invalid_search");
    const search = q ? " AND (instr(lower(r.request_code),lower(?))>0 OR instr(lower(c.first_name),lower(?))>0 OR instr(lower(c.last_name),lower(?))>0)" : "";
    const values = [...access.values, ...(q ? [q, q, q] : [])];
    const count = await db.prepare("SELECT count(*) AS total" + base + search).bind(...values).first<{ total: number }>();
    const rows = await db.prepare("SELECT r.id,r.request_code,r.status,r.source,r.assigned_agent_id,r.created_at,c.first_name,c.last_name" +
      base + search + " ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?").bind(...values, limit, offset).all();
    return { status: 200, body: { success: true, rows: rows.results, total: count?.total ?? 0, limit, offset } };
  } catch { return fail(503, "service_unavailable"); }
}
