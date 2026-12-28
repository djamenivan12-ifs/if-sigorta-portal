import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes, matchesFile, type Bucket } from "./requests.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
}
interface Database extends AuthDatabase { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown[]> }
interface Env {
  APP_ENV: string; ENABLE_PREVIEW_STAFF?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string;
  DB?: Database; DOCUMENTS?: Partial<Bucket>;
}
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const date = (value: FormDataEntryValue | null): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
};
const digest = async (value: ArrayBuffer | string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
  typeof value === "string" ? new TextEncoder().encode(value) : value)), b => b.toString(16).padStart(2, "0")).join("");

export async function handlePolicies(request: Request, env: Env): Promise<Reply | null> {
  const match = new URL(request.url).pathname.match(/^\/api\/admin\/requests\/([a-zA-Z0-9_-]{1,128})\/policy$/);
  if (!match) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_STAFF !== "true" || env.ENABLE_PREVIEW_AUTH !== "true") return fail(404, "not_found");
  if (request.method !== "POST") return fail(405, "method_not_allowed");
  if (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN) return fail(403, "origin_not_allowed");
  const db = env.DB, bucket = env.DOCUMENTS;
  if (!db || !bucket?.put) return fail(503, "service_unavailable");
  const id = match[1];
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (!["admin", "agent"].includes(user.role)) return fail(403, "forbidden");
    const dossier = await db.prepare("SELECT status,assigned_agent_id,insurance_duration_years,policy_start_date,policy_end_date FROM insurance_requests WHERE id=?")
      .bind(id).first<{ status: string; assigned_agent_id: string | null; insurance_duration_years: number; policy_start_date: string | null; policy_end_date: string | null }>();
    if (!dossier) return fail(404, "not_found");
    if (user.role === "agent" && dossier.assigned_agent_id !== user.id) return fail(403, "forbidden");
    const contentType = request.headers.get("content-type") ?? "";
    if (!/^multipart\/form-data;\s*boundary=/i.test(contentType)) return fail(400, "invalid_body");
    const bytes = await readBytes(request, 20 * 1024 * 1024 + 8192);
    if (!bytes) return fail(400, "invalid_body");
    let form: FormData;
    try { form = await new Response(bytes, { headers: { "content-type": contentType } }).formData(); } catch { return fail(400, "invalid_body"); }
    const operation = form.get("operationId"), start = form.get("policyStartDate"), end = form.get("policyEndDate");
    if (typeof operation !== "string" || !uuid.test(operation) || !date(start) || !date(end) || end <= start) return fail(400, "invalid_body");
    const files: { year: number; bytes: ArrayBuffer; sha: string }[] = [];
    for (const year of [1, 2]) {
      const file = form.get("year" + year);
      if (!file) continue;
      if (year > dossier.insurance_duration_years || typeof file === "string" || file.type !== "application/pdf" ||
          file.size < 1 || file.size > 10 * 1024 * 1024) return fail(400, "invalid_document");
      const data = await file.arrayBuffer();
      if (!matchesFile(data, "application/pdf")) return fail(400, "invalid_document");
      files.push({ year, bytes: data, sha: await digest(data) });
    }
    const fingerprint = await digest(JSON.stringify([id, user.id, start, end, files.map(f => [f.year, f.sha])]));
    const prior = await db.prepare("SELECT request_id,actor_id,fingerprint FROM policy_workflow_operations WHERE id=?")
      .bind(operation).first<{ request_id: string; actor_id: string; fingerprint: string }>();
    const result = async () => {
      const row = await db.prepare("SELECT status FROM insurance_requests WHERE id=?").bind(id).first<{ status: string }>();
      return { status: 200, body: { success: true, completed: row?.status === "policy_available", status: row?.status, uploadedYears: files.map(f => f.year) } };
    };
    if (prior) return prior.request_id === id && prior.actor_id === user.id && prior.fingerprint === fingerprint ? await result() : fail(409, "operation_conflict");
    if (!["policy_preparation", "policy_available"].includes(dossier.status)) return fail(409, "invalid_status");
    if (!files.length && start === dossier.policy_start_date && end === dossier.policy_end_date) return fail(400, "no_changes");
    const staged: { year: number; id: string }[] = [];
    const expires = Math.floor(Date.now() / 1000) + 1800;
    for (const file of files) {
      const objectId = crypto.randomUUID(), key = "documents/v1/" + crypto.randomUUID();
      await db.prepare("INSERT INTO policy_upload_objects(id,request_id,actor_id,storage_key,state,expires_at) VALUES (?,?,?,?,'staged',?)")
        .bind(objectId, id, user.id, key, expires).first();
      const written = await bucket.put(key, file.bytes, { onlyIf: new Headers({ "if-none-match": "*" }), sha256: file.sha,
        httpMetadata: { contentType: "application/octet-stream", contentDisposition: "attachment", cacheControl: "private, no-store" } });
      if (!written) return fail(503, "upload_failed");
      await db.prepare("INSERT INTO document_integrity(storage_key,sha256) VALUES (?,?)").bind(key, file.sha).first();
      staged.push({ year: file.year, id: objectId });
    }
    const statements = [
      db.prepare("INSERT INTO policy_workflow_operations(id,request_id,actor_id,fingerprint) VALUES (?,?,?,?)").bind(operation, id, user.id, fingerprint),
      ...staged.flatMap(file => [
        db.prepare("INSERT INTO insurance_policies(id,request_id,policy_year,storage_path,uploaded_at) VALUES (?,?,?," +
          "(SELECT storage_key FROM policy_upload_objects WHERE id=? AND request_id=? AND actor_id=? AND state='staged'),strftime('%Y-%m-%dT%H:%M:%fZ','now')) " +
          "ON CONFLICT(request_id,policy_year) DO UPDATE SET storage_path=excluded.storage_path,uploaded_at=excluded.uploaded_at")
          .bind(crypto.randomUUID(), id, file.year, file.id, id, user.id),
        db.prepare("UPDATE policy_upload_objects SET state='adopted' WHERE id=? AND state='staged'").bind(file.id),
      ]),
      db.prepare("UPDATE insurance_requests SET policy_start_date=?,policy_end_date=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')," +
        "status=CASE WHEN (SELECT count(*) FROM insurance_policies p WHERE p.request_id=insurance_requests.id " +
        "AND p.policy_year<=insurance_requests.insurance_duration_years AND p.storage_path GLOB 'documents/v1/*' " +
        "AND EXISTS (SELECT 1 FROM document_integrity i WHERE i.storage_key=p.storage_path))=insurance_duration_years " +
        "THEN 'policy_available' ELSE 'policy_preparation' END WHERE id=?").bind(start, end, id),
      db.prepare("INSERT INTO request_activity(id,request_id,actor_id,action) VALUES (?,?,?,'policies_updated')").bind(crypto.randomUUID(), id, user.id),
    ];
    try { await db.batch(statements); } catch { return fail(409, "policy_changed"); }
    return await result();
  } catch { return fail(503, "service_unavailable"); }
}
