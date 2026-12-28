import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";

interface Statement { bind(...v: unknown[]): Statement; first<T = unknown>(): Promise<T | null>; all<T = unknown>(): Promise<{ results: T[] }> }
interface Database extends AuthDatabase { prepare(sql: string): Statement; batch(s: Statement[]): Promise<unknown[]> }
interface Env { APP_ENV: string; ENABLE_PREVIEW_ACCOUNTING?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string; DB?: Database }
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
const resources = {
  "insurance-companies": { table: "insurance_companies", fields: ["name","is_active"] },
  "insurance-cost-rates": { table: "insurance_cost_rates", fields: ["insurance_company_id","min_age","max_age","duration_years","real_cost_minor","effective_from","is_active"] },
  "public-prices": { table: "insurance_price_ranges", fields: ["minimum_age","maximum_age","one_year_price_minor","two_year_price_minor","is_active"] },
  "partner-prices": { table: "partner_price_ranges", fields: ["partner_id","minimum_age","maximum_age","one_year_price_minor","two_year_price_minor","is_active"] },
} as const;
type Resource = keyof typeof resources;
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const identifier = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(v);
const integer = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
function validDate(v: unknown): boolean {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === v;
}
function validate(resource: Resource, f: Record<string, unknown>): boolean {
  if (f.is_active !== 0 && f.is_active !== 1) return false;
  if (resource === "insurance-companies") return typeof f.name === "string" && f.name.trim() === f.name && f.name.length >= 1 && f.name.length <= 120;
  if (resource === "insurance-cost-rates") return identifier(f.insurance_company_id) &&
    integer(f.min_age,0,120) && integer(f.max_age,Number(f.min_age),120) &&
    (f.duration_years === 1 || f.duration_years === 2) && integer(f.real_cost_minor,0,99999999999) && validDate(f.effective_from);
  return (resource !== "partner-prices" || identifier(f.partner_id)) && integer(f.minimum_age,0,120) &&
    integer(f.maximum_age,Number(f.minimum_age),120) && integer(f.one_year_price_minor,1,99999999999) &&
    integer(f.two_year_price_minor,1,99999999999);
}
function numericId(): number {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return b.reduce((n,x) => n * 256 + x, 0) || 1;
}

export async function handlePricingAdmin(request: Request, env: Env): Promise<Reply | null> {
  const match = new URL(request.url).pathname.match(/^\/api\/admin\/pricing\/(insurance-companies|insurance-cost-rates|public-prices|partner-prices|partner-options|insurer-options)$/);
  if (!match) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_ACCOUNTING !== "true" || env.ENABLE_PREVIEW_AUTH !== "true") return fail(404,"not_found");
  if (!["GET","POST","PATCH"].includes(request.method)) return fail(405,"method_not_allowed");
  const directory = match[1].endsWith("-options");
  if (directory && request.method !== "GET") return fail(405,"method_not_allowed");
  if (request.method !== "GET" && (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN)) return fail(403,"origin_not_allowed");
  const db = env.DB;
  if (!db) return fail(503,"service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401,"unauthenticated");
    if (user.role !== "admin") return fail(403,"forbidden");
    const raw = new URL(request.url).searchParams.get("offset") ?? "0";
    if (request.method === "GET" && !/^\d{1,6}$/.test(raw)) return fail(400,"invalid_pagination");
    if (directory) {
      const query = match[1] === "partner-options"
        ? "SELECT id,company_name AS name,code,is_active FROM partners ORDER BY company_name COLLATE NOCASE,id"
        : "SELECT id,name,business_code AS code,is_active FROM insurance_companies ORDER BY name COLLATE NOCASE,id";
      const {results} = await db.prepare(query + " LIMIT 201 OFFSET ?").bind(Number(raw)).all();
      return { status: 200, body: { success: true, rows: results.slice(0,200), hasMore: results.length > 200 } };
    }
    const resource = match[1] as Resource, {table,fields} = resources[resource];
    const version = "json_array(id," + fields.join(",") + ")";
    if (request.method === "GET") {
      const order = {
        "insurance-companies":"name COLLATE NOCASE,id",
        "insurance-cost-rates":"insurance_company_id,min_age,duration_years,effective_from DESC,id",
        "partner-prices":"partner_id,minimum_age,id",
        "public-prices":"minimum_age,id"
      }[resource];
      const rows = await db.prepare("SELECT id," + fields.join(",") + "," + version + " AS version FROM " + table + " ORDER BY " + order + " LIMIT 201 OFFSET ?")
        .bind(Number(raw)).all();
      return { status: 200, body: { success: true, rows: rows.results.slice(0,200), hasMore: rows.results.length > 200 } };
    }
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail(400,"invalid_body");
    const bytes = await readBytes(request, 16000);
    if (!bytes) return fail(400,"invalid_body");
    let body: Record<string, unknown>;
    try { body = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)); } catch { return fail(400,"invalid_body"); }
    if (!body || !uuid(body.operationId) || !body.fields || typeof body.fields !== "object" || Array.isArray(body.fields)) return fail(400,"invalid_body");
    const f = body.fields as Record<string, unknown>;
    if (Object.keys(f).some(k => !(fields as readonly string[]).includes(k)) || !validate(resource,f)) return fail(400,"invalid_fields");
    const edit = request.method === "PATCH", numeric = resource === "public-prices" || resource === "partner-prices";
    if (edit && (!(numeric ? integer(body.id,1,9007199254740991) : identifier(body.id)) ||
        typeof body.version !== "string" || body.version.length > 1000)) return fail(400,"invalid_body");
    const values = fields.map(k => f[k]), op = body.operationId, action = (edit ? "edit:" : "create:") + resource;
    const payload = JSON.stringify({ id: edit ? body.id : null, version: edit ? body.version : null, fields: values });
    const prior = await db.prepare("SELECT actor,action,payload_json,result_json FROM accounting_operations WHERE id=?")
      .bind(op).first<{actor:string;action:string;payload_json:string;result_json:string}>();
    if (prior) return prior.actor === user.id && prior.action === action && prior.payload_json === payload
      ? { status: 200, body: JSON.parse(prior.result_json) } : fail(409,"operation_conflict");
    const id = edit ? body.id : numeric ? numericId() : op;
    const result = { success: true, id };
    // A guarded ledger insert and its foreign-key reference make stale edits fail atomically.
    const ledger = edit
      ? db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) SELECT ?,?,?,?,? FROM " + table + " WHERE id=? AND " + version + "=?")
        .bind(op,user.id,action,payload,JSON.stringify(result),id,body.version)
      : db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) VALUES (?,?,?,?,?)")
        .bind(op,user.id,action,payload,JSON.stringify(result));
    const statements = [ledger, db.prepare("INSERT INTO accounting_operation_idempotency(operation_key,accounting_operation_id) VALUES (?,?)").bind(op,op)];
    if (edit && resource === "insurance-cost-rates") statements.push(db.prepare("UPDATE accounting_rate_actor_context SET actor=? WHERE singleton_id=1").bind(user.id));
    if (edit) {
      const timestamp = resource === "partner-prices" ? "" : ",updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')";
      statements.push(db.prepare("UPDATE " + table + " SET " + fields.map(k => k + "=?").join(",") + timestamp + " WHERE id=?").bind(...values,id));
    } else {
      statements.push(db.prepare("INSERT INTO " + table + "(id," + fields.join(",") + ") VALUES (" + Array(fields.length+1).fill("?").join(",") + ")").bind(id,...values));
    }
    if (edit && resource === "insurance-cost-rates") statements.push(db.prepare("UPDATE accounting_rate_actor_context SET actor=NULL WHERE singleton_id=1"));
    try { await db.batch(statements); } catch { return fail(409,"pricing_conflict"); }
    return { status: 200, body: result };
  } catch { return fail(503,"service_unavailable"); }
}
