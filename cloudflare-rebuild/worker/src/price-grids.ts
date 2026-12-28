import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";

interface Statement { bind(...v: unknown[]): Statement; first<T = unknown>(): Promise<T | null> }
interface Database extends AuthDatabase { prepare(sql: string): Statement; batch(s: Statement[]): Promise<unknown[]> }
interface Env { APP_ENV: string; ENABLE_PREVIEW_ACCOUNTING?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string; DB?: Database }
type Reply = { status: number; body: Record<string, unknown> };
type Price = {
  minimum_age: number; maximum_age: number;
  one_year_price_minor: number; two_year_price_minor: number; is_active: number;
};
type Snapshot = [string, number, [number, number, number, number, number, number][]][];
type Submission = { operationId: string; revision: string; rows: Price[] };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
const encoder = new TextEncoder();
const action = "apply:partner-grids";
const maxBytes = 1_800_000; // Headroom below D1's 2 MB limit for a single value.
const fields = ["minimum_age", "maximum_age", "one_year_price_minor", "two_year_price_minor", "is_active"] as const;

// The exact same ordered, compact snapshot is used for reads and at the point of
// commit. Include inactive partners, empty grids, row IDs and individual edits.
// Check the byte budget before concatenation so an oversized global grid can
// still be edited one partner at a time.
const snapshotSql =
  "WITH grids AS MATERIALIZED (" +
    "SELECT p.id, json_array(p.id, p.is_active, json((" +
      "SELECT json_group_array(json_array(id," + fields.join(",") + ")) FROM (" +
        "SELECT * FROM partner_price_ranges WHERE partner_id=p.id ORDER BY minimum_age,maximum_age" +
      ")" +
    "))) AS state FROM partners p WHERE (? IS NULL OR p.id=?)" +
  ") SELECT CASE WHEN COALESCE((SELECT SUM(length(CAST(state AS BLOB))+1) FROM grids),0)+1 <= " + maxBytes +
  " THEN (SELECT '[' || COALESCE(group_concat(state),'') || ']' FROM (SELECT state FROM grids ORDER BY id)) END AS snapshot";

async function revisionOf(scope: string | null, state: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify(scope) + ":" + state));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

function describe(snapshot: Snapshot, revision: string): Reply {
  let activeCount = 0, rangeCount = 0;
  let rows: Price[] | null = [];
  let first: string | undefined;
  for (const [, active, grid] of snapshot) {
    activeCount += active;
    rangeCount += grid.length;
    if (rows === null) continue;
    const prices = grid.map(([, minimum_age, maximum_age, one_year_price_minor, two_year_price_minor, is_active]) =>
      ({ minimum_age, maximum_age, one_year_price_minor, two_year_price_minor, is_active }));
    const serialized = JSON.stringify(prices);
    if (first === undefined) { first = serialized; rows = prices; }
    else if (first !== serialized) rows = null;
  }
  return { status: 200, body: { success: true, revision, partnerCount: snapshot.length, activeCount, rangeCount, rows } };
}

const integer = (v: unknown, low: number, high: number) => Number.isSafeInteger(v) && Number(v) >= low && Number(v) <= high;
async function parseSubmission(request: Request): Promise<Submission | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  const bytes = await readBytes(request, 65536);
  if (!bytes) return null;
  let data: Submission;
  try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return null; }
  if (!data || Object.keys(data).length !== 3 || typeof data.operationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.operationId) ||
      typeof data.revision !== "string" || !/^[0-9a-f]{64}$/.test(data.revision) ||
      !Array.isArray(data.rows) || data.rows.length < 1 || data.rows.length > 200) return null;
  const rows: Price[] = [];
  for (const row of data.rows) {
    if (!row || Object.keys(row).length !== fields.length ||
        !integer(row.minimum_age, 0, 120) || !integer(row.maximum_age, row.minimum_age, 120) ||
        !integer(row.one_year_price_minor, 1, 99999999999) || !integer(row.two_year_price_minor, 1, 99999999999) ||
        (row.is_active !== 0 && row.is_active !== 1)) return null;
    const { minimum_age, maximum_age, one_year_price_minor, two_year_price_minor, is_active } = row;
    rows.push({ minimum_age, maximum_age, one_year_price_minor, two_year_price_minor, is_active });
  }
  rows.sort((a, b) => a.minimum_age - b.minimum_age || a.maximum_age - b.maximum_age);
  let end = -1;
  for (const [i, row] of rows.entries()) {
    if (i && rows[i-1].minimum_age === row.minimum_age && rows[i-1].maximum_age === row.maximum_age) return null;
    if (row.is_active) {
      if (row.minimum_age <= end) return null;
      end = row.maximum_age;
    }
  }
  return { operationId: data.operationId, revision: data.revision, rows };
}

function fitsSnapshot(snapshot: Snapshot, rows: Price[]): boolean {
  // Reserve 20 digits for every retained or newly generated row ID.
  const bytesPerGrid = JSON.stringify(rows.map(r => fields.map(k => r[k]))).length + 21 * rows.length;
  let bytes = 1;
  for (const [id] of snapshot) bytes += encoder.encode(JSON.stringify(id)).length + 6 + bytesPerGrid;
  return bytes <= maxBytes;
}

async function apply(db: Database, actor: string, scope: string | null, submission: Submission, state: string | null): Promise<Reply> {
  const { operationId, revision, rows } = submission;
  const payload = JSON.stringify({ partnerId: scope, revision, rows });
  const replay = async (): Promise<Reply | null> => {
    const prior = await db.prepare("SELECT actor,action,payload_json,result_json FROM accounting_operations WHERE id=?")
      .bind(operationId).first<{ actor: string; action: string; payload_json: string; result_json: string }>();
    if (!prior) return null;
    return prior.actor === actor && prior.action === action && prior.payload_json === payload
      ? { status: 200, body: JSON.parse(prior.result_json) } : fail(409, "operation_conflict");
  };
  const previous = await replay();
  if (previous) return previous;
  if (!state) return fail(413, "grid_too_large");
  if (await revisionOf(scope, state) !== revision) return fail(409, "stale_revision");
  const snapshot: Snapshot = JSON.parse(state);
  if (!snapshot.length) return fail(404, "partner_not_found");
  if (!fitsSnapshot(snapshot, rows)) return fail(413, "grid_too_large");
  const result = { success: true, partnerCount: snapshot.length };
  const prices = JSON.stringify(rows);
  const scopeSql = "(? IS NULL OR partner_id=?)";
  // A stale state makes result_json NULL, aborting the entire D1 batch via NOT NULL.
  // Recheck admin privileges and insert the immutable audit entry in that same write.
  const operations = [
    db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) VALUES (?,?,?,?," +
      "CASE WHEN (" + snapshotSql + ")=? AND EXISTS (SELECT 1 FROM auth_identities WHERE id=? AND role='admin' AND is_active=1) THEN ? END)")
      .bind(operationId, actor, action, payload, scope, scope, state, actor, JSON.stringify(result)),
    db.prepare("INSERT INTO accounting_operation_idempotency(operation_key,accounting_operation_id) VALUES (?,?)")
      .bind(operationId, operationId),
    // Remove omitted bands before new ones are inserted. Disable retained rows
    // first so swaps cannot trip the immediate SQLite overlap triggers.
    db.prepare("DELETE FROM partner_price_ranges WHERE " + scopeSql + " AND (minimum_age, maximum_age) NOT IN " +
      "(SELECT json_extract(value,'$.minimum_age'),json_extract(value,'$.maximum_age') FROM json_each(?))")
      .bind(scope, scope, prices),
    db.prepare("UPDATE partner_price_ranges SET is_active=0 WHERE " + scopeSql + " AND is_active=1").bind(scope, scope),
    // One JSON parameter covers even 200 bands. The unique age-band key keeps
    // existing IDs. Fresh 48-bit IDs avoid recycling just-deleted rowids.
    db.prepare("INSERT INTO partner_price_ranges(id,partner_id," + fields.join(",") + ") " +
      "SELECT 1+abs(random()%281474976710655),p.id," + fields.map(k => "json_extract(j.value,'$." + k + "')").join(",") +
      " FROM partners p CROSS JOIN json_each(?) j WHERE (? IS NULL OR p.id=?) " +
      "ON CONFLICT(partner_id,minimum_age,maximum_age) DO UPDATE SET " +
      "one_year_price_minor=excluded.one_year_price_minor,two_year_price_minor=excluded.two_year_price_minor,is_active=excluded.is_active")
      .bind(prices, scope, scope),
  ];
  try { await db.batch(operations); }
  catch {
    // Another administrator (or an identical retry) may have committed after the read.
    const concurrent = await replay();
    if (concurrent) return concurrent;
    const current = await db.prepare(snapshotSql).bind(scope, scope).first<{ snapshot: string | null }>();
    return current?.snapshot !== state ? fail(409, "stale_revision") : fail(503, "service_unavailable");
  }
  return { status: 200, body: result };
}

export async function handlePriceGrids(request: Request, env: Env): Promise<Reply | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/admin/pricing/partner-grids") return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_ACCOUNTING !== "true" || env.ENABLE_PREVIEW_AUTH !== "true") return fail(404, "not_found");
  if (!["GET", "PUT"].includes(request.method)) return fail(405, "method_not_allowed");
  if (request.method === "PUT" && (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN)) return fail(403, "origin_not_allowed");
  const db = env.DB;
  if (!db) return fail(503, "service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (user.role !== "admin") return fail(403, "forbidden");
    const scope = url.searchParams.get("partnerId");
    // A misspelled or empty partner selector must never turn into a bulk update.
    if (url.searchParams.size !== (scope === null ? 0 : 1) || (scope !== null && !/^[a-zA-Z0-9_-]{1,128}$/.test(scope))) {
      return fail(400, "invalid_partner");
    }
    const submission = request.method === "PUT" ? await parseSubmission(request) : null;
    if (request.method === "PUT" && !submission) return fail(400, "invalid_grid");
    const current = await db.prepare(snapshotSql).bind(scope, scope).first<{ snapshot: string | null }>();
    if (!current) return fail(503, "service_unavailable");
    if (submission) return await apply(db, user.id, scope, submission, current.snapshot);
    if (!current.snapshot) return fail(413, "grid_too_large");
    const snapshot: Snapshot = JSON.parse(current.snapshot);
    if (scope && !snapshot.length) return fail(404, "partner_not_found");
    return describe(snapshot, await revisionOf(scope, current.snapshot));
  } catch { return fail(503, "service_unavailable"); }
}
