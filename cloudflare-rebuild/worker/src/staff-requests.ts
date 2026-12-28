import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase, type VerifiedStaff } from "./auth.ts";
import { isPrivateDocumentKey } from "./document-key.ts";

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
const statuses = new Set(["draft", "waiting_payment", "payment_review", "payment_confirmed", "payment_rejected",
  "policy_preparation", "policy_available", "cancelled"]);
const partnerStatusGroups = new Map([
  ["waiting", ["waiting_payment", "payment_rejected"]], ["review", ["payment_review"]],
  ["processing", ["payment_confirmed", "policy_preparation"]], ["available", ["policy_available"]]
]);
const istanbulClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Istanbul", hourCycle: "h23", hour: "2-digit", minute: "2-digit"
});
function midnight(day: string, nextDay = false): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  if (nextDay) date.setUTCDate(date.getUTCDate() + 1);
  // At 00:00 UTC Istanbul is already on the same calendar day, ahead by its local offset.
  const [hour, minute] = istanbulClock.format(date).split(":").map(Number);
  return date.getTime() / 1000 - hour * 3600 - minute * 60;
}

const snapshot = (field: string) => "coalesce(json_extract(r.client_snapshot,'$." + field + "'),c." + field + ")";
const firstName = snapshot("first_name"), lastName = snapshot("last_name"), nationality = "trim(" + snapshot("nationality") + ")";
const country = snapshot("whatsapp_country_code"), phone = snapshot("whatsapp_number");

function filters(params: URLSearchParams, user: VerifiedStaff, partner: boolean) {
  const read = (key: string) => params.get(key)?.trim() ?? "";
  const q = read("q"), status = read("status"), where: string[] = [], values: (string | number)[] = [];
  if (status) {
    const states = (partner && partnerStatusGroups.get(status)) || (statuses.has(status) ? [status] : null);
    if (!states) return null;
    where.push("r.status IN (" + states.map(() => "?").join(",") + ")");
    values.push(...states);
  }
  if (q) {
    const terms = ["r.request_code", firstName + "||' '||" + lastName, lastName + "||' '||" + firstName];
    if (!partner) terms.push("r.passport_number", "r.kimlik_number", "p.company_name", "p.code");
    const matches = terms.map(term => "instr(lower(" + term + "),lower(?))>0");
    values.push(...terms.map(() => q));
    const digits = q.replace(/\D/g, "");
    if (!partner && digits && /^[+\d\s().-]+$/.test(q)) {
      matches.push("instr(" + country + "||" + phone + ",?)>0"); values.push(digits);
    }
    where.push("(" + matches.join(" OR ") + ")");
  }
  const source = read("source"), duration = read("duration"), nation = read("nationality"), agent = read("agent");
  const from = read("dateFrom"), to = read("dateTo");
  if (partner && (source || duration || nation || agent || from || to)) return null;
  if ((source && !["direct", "partner"].includes(source)) || (duration && !["1", "2"].includes(duration)) ||
      nation.length > 120 || (agent && !idPattern.test(agent)) || (from && to && from > to)) return null;
  if (source) { where.push("r.source=?"); values.push(source); }
  if (duration) { where.push("r.insurance_duration_years=?"); values.push(Number(duration)); }
  if (nation) { where.push(nationality + "=? COLLATE NOCASE"); values.push(nation); }
  if (agent === "unassigned") where.push("r.assigned_agent_id IS NULL");
  else if (agent) { where.push("r.assigned_agent_id=?"); values.push(agent === "me" ? user.id : agent); }
  for (const [day, exclusive] of [[from, false], [to, true]] as const) {
    if (!day) continue;
    const boundary = midnight(day, exclusive);
    if (boundary === null) return null;
    where.push("unixepoch(r.created_at)" + (exclusive ? "<" : ">=") + "?"); values.push(boundary);
  }
  return { sql: where.length ? " AND " + where.join(" AND ") : "", values };
}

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
  if (!canServe(env) || env.ENABLE_PREVIEW_STAFF !== "true" || env.ENABLE_PREVIEW_AUTH !== "true") return fail(404, "not_found");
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
        if ("expectedAgentId" in body && body.expectedAgentId !== current.assigned_agent_id) return fail(409, "assignment_changed");
        if (target && !await db.prepare("SELECT id FROM auth_identities WHERE id=? AND is_active=1 AND role IN ('admin','agent')").bind(target).first()) {
          return fail(404, "agent_not_found");
        }
      } else {
        if (!["waiting_payment", "payment_review", "payment_confirmed", "policy_preparation"].includes(current.status)) return fail(409, "invalid_status");
        if (current.assigned_agent_id && current.assigned_agent_id !== user.id) return fail(409, "already_claimed");
      }
      if (current.assigned_agent_id === target) return { status: 200, body: { success: true, unchanged: true, requestId: id, agentId: target } };
      try {
        // The database guard, assignment and audit event share one transaction.
        await db.prepare("INSERT INTO request_assignment_operations(id,request_id,actor_id,previous_id,target_id,kind) VALUES (?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), id, user.id, current.assigned_agent_id, target, action).first();
      } catch { return fail(409, "assignment_changed"); }
      return { status: 200, body: { success: true, requestId: id, agentId: target, unchanged: false } };
    }
    const access = scope(user, partner);
    const tables = " FROM insurance_requests r JOIN clients c ON c.id=r.client_id";
    const scoped = " WHERE 1=1" + access.sql;
    const base = tables + scoped;
    if (id) {
      const row = await db.prepare("SELECT " + (partner ? "" : "r.client_id,r.assigned_agent_id,") +
        "r.id,r.request_code,r.status,r.source,r.calculated_age,r.calculated_price_minor," +
        "r.insurance_duration_years,r.has_kimlik,r.insurance_start_date,r.created_at,r.updated_at,r.policy_start_date,r.policy_end_date," +
        firstName + " AS first_name," + lastName + " AS last_name,c.birth_date," + nationality + " AS nationality," +
        country + " AS whatsapp_country_code," + phone + " AS whatsapp_number," +
        "c.street,c.building_number,c.apartment_number" + base + " AND r.id=?")
        .bind(...access.values, id).first<{ status: string; insurance_duration_years: number }>();
      if (!row) return fail(404, "not_found");
      const docs = await db.prepare("SELECT id,document_type,original_file_name,mime_type,file_size FROM uploaded_documents WHERE request_id=?")
        .bind(id).all();
      const payment = await db.prepare("SELECT id,payment_method,status,submitted_at,verified_at,rejection_reason, " +
        "EXISTS(SELECT 1 FROM payment_receipt_current c JOIN payment_receipt_objects o ON o.id=c.receipt_object_id " +
        "WHERE c.payment_id=payments.id AND o.request_id=payments.request_id AND o.state='adopted') AS receipt_available FROM payments WHERE request_id=?")
        .bind(id).first();
      const policies = row.status === "policy_available" || (!partner && row.status === "policy_preparation")
        ? (await db.prepare("SELECT id,policy_year,storage_path FROM insurance_policies WHERE request_id=? AND policy_year<=? ORDER BY policy_year")
          .bind(id, row.insurance_duration_years).all<{id:string;policy_year:number;storage_path:string}>()).results
          .map(p => ({ id: p.id, policy_year: p.policy_year, available: isPrivateDocumentKey(p.storage_path) })) : [];
      return { status: 200, body: { success: true, request: row, documents: docs.results, payment, policies } };
    }
    const rawLimit = url.searchParams.get("limit") ?? "20", rawOffset = url.searchParams.get("offset") ?? "0";
    if (!/^\d{1,2}$/.test(rawLimit) || !/^\d{1,6}$/.test(rawOffset)) return fail(400, "invalid_pagination");
    const limit = Number(rawLimit), offset = Number(rawOffset);
    if (limit < 1 || limit > 50) return fail(400, "invalid_pagination");
    if ((url.searchParams.get("q") ?? "").trim().length > (partner ? 200 : 100)) return fail(400, "invalid_search");
    const selected = filters(url.searchParams, user, partner);
    if (!selected) return fail(400, "invalid_filter");
    const values = [...access.values, ...selected.values];
    const filtered = tables + (partner ? "" : " LEFT JOIN partners p ON p.id=r.partner_id") + scoped + selected.sql;
    const count = await db.prepare("SELECT count(*) AS total" + filtered).bind(...values).first<{ total: number }>();
    const rows = await db.prepare("SELECT r.id,r.request_code,r.status,r.insurance_duration_years,r.calculated_price_minor,r.created_at," +
      (partner ? "" : "r.source,r.assigned_agent_id,p.company_name,p.code AS partner_code," + nationality + " AS nationality,") +
      firstName + " AS first_name," + lastName + " AS last_name" + filtered +
      " ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?").bind(...values, limit, offset).all();
    const body: Record<string, unknown> = { success: true, rows: rows.results, total: count?.total ?? 0, limit, offset };
    if (!partner) {
      const nations = await db.prepare("SELECT DISTINCT " + nationality + " AS nation" + base +
        " AND " + nationality + "<>'' ORDER BY nation COLLATE NOCASE").bind(...access.values).all<{ nation: string }>();
      body.nationalities = nations.results.map(row => row.nation);
    }
    if (user.role === "admin") {
      const agents = await db.prepare("SELECT i.id,coalesce(nullif(trim(s.display_name),''),a.email,i.id) AS name " +
        "FROM auth_identities i LEFT JOIN staff_profiles s ON s.user_id=i.id LEFT JOIN auth_credentials a ON a.user_id=i.id " +
        "WHERE i.role IN ('admin','agent') AND i.is_active=1 ORDER BY name COLLATE NOCASE,i.id").all();
      body.agents = agents.results;
    }
    return { status: 200, body };
  } catch { return fail(503, "service_unavailable"); }
}
