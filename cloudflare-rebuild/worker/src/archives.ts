import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { canServe } from "./environment.ts";
import type { Bucket } from "./requests.ts";

interface Statement {
  bind(...v: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface Database extends AuthDatabase {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}
interface ObjectStore extends Bucket {
  get(key: string): Promise<{ size: number; arrayBuffer(): Promise<ArrayBuffer> } | null>;
}
interface Env {
  APP_ENV: string; ENABLE_PREVIEW_AUTH?: string; ENABLE_PREVIEW_STAFF?: string;
  AUTH_ORIGIN?: string; DB?: Database; DOCUMENTS?: Partial<ObjectStore>;
}
type FileEntry = { key: string; sha256: string; bytes: number };
type Manifest = { version: 1; request: Record<string, unknown>; client: Record<string, unknown>;
  records: Record<string, Record<string, unknown>[]>; files: FileEntry[] };
type IndexRow = { id: string; request_id: string; request_code: string; storage_key: string; sha256: string; file_count: number };
const validId = /^[a-zA-Z0-9_-]{1,128}$/;
const documentKey = /^documents\/v1\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const fail = (status: number, error: string) => Response.json({ success: false, error }, { status, headers });
const hash = async (bytes: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  b => b.toString(16).padStart(2, "0")).join("");

// A D1 batch reads a consistent point-in-time snapshot. Keep credentials, sessions,
// upload tokens and notification lease tokens out of the archive.
const sections: Record<string, string> = {
  payments: "SELECT * FROM payments WHERE request_id=? ORDER BY id LIMIT 501",
  documents: "SELECT d.*,i.sha256 AS original_sha256 FROM uploaded_documents d LEFT JOIN document_integrity i ON i.storage_key=d.storage_key WHERE d.request_id=? ORDER BY d.id LIMIT 501",
  receipts: "SELECT id,request_id,storage_key,sha256,original_file_name,mime_type,file_size,state FROM payment_receipt_objects WHERE request_id=? AND state='adopted' ORDER BY id LIMIT 501",
  policies: "SELECT p.*,i.sha256 AS original_sha256 FROM insurance_policies p LEFT JOIN document_integrity i ON i.storage_key=p.storage_path WHERE p.request_id=? ORDER BY p.id LIMIT 501",
  refunds: "SELECT * FROM client_refunds WHERE request_id=? ORDER BY id LIMIT 501",
  refundVoids: "SELECT v.* FROM client_refund_voids v JOIN client_refunds r ON r.id=v.refund_id WHERE r.request_id=? ORDER BY v.refund_id LIMIT 501",
  refundProofs: "SELECT p.id,p.storage_key,p.sha256,p.mime_type FROM refund_proof_objects p JOIN client_refunds r ON r.proof_object_id=p.id WHERE r.request_id=? AND p.state='adopted' ORDER BY p.id LIMIT 501",
  activity: "SELECT * FROM request_activity WHERE request_id=? ORDER BY id LIMIT 501",
  assignments: "SELECT * FROM request_assignment_operations WHERE request_id=? ORDER BY id LIMIT 501",
  notes: "SELECT * FROM internal_notes WHERE request_id=? ORDER BY id LIMIT 501",
  noteRevisions: "SELECT v.* FROM internal_note_revisions v JOIN internal_notes n ON n.id=v.note_id WHERE n.request_id=? ORDER BY v.note_id,v.version LIMIT 501",
  decisions: "SELECT * FROM payment_decision_operations WHERE request_id=? ORDER BY id LIMIT 501",
  policyOperations: "SELECT * FROM policy_workflow_operations WHERE request_id=? ORDER BY id LIMIT 501",
  partnerOperations: "SELECT * FROM partner_submission_operations WHERE request_id=? ORDER BY partner_id,submission_id LIMIT 501",
  renewals: "SELECT * FROM insurance_renewals WHERE request_id=? ORDER BY id LIMIT 501",
  notifications: "SELECT id,event_key,request_id,template,status,attempts,provider_id,last_error,created_at FROM notification_outbox WHERE request_id=? ORDER BY id LIMIT 501",
};

export async function createArchive(db: Database, bucket: ObjectStore, requestId: string, actor: string | null): Promise<IndexRow | null> {
  if (!validId.test(requestId)) throw Error("invalid_request");
  const names = Object.keys(sections);
  const statements = [
    db.prepare("SELECT * FROM insurance_requests WHERE id=? AND status='cancelled'").bind(requestId),
    db.prepare("SELECT c.* FROM clients c JOIN insurance_requests r ON r.client_id=c.id WHERE r.id=? AND r.status='cancelled'").bind(requestId),
    ...names.map(name => db.prepare(sections[name]).bind(requestId)),
  ];
  const results = await db.batch(statements) as { results: Record<string, unknown>[] }[];
  if (!results[0]?.results[0] || !results[1]?.results[0]) return null;
  const records: Manifest["records"] = {};
  for (let i = 0; i < names.length; i++) {
    const rows = results[i + 2].results;
    if (rows.length > 500) throw Error("archive_too_large");
    records[names[i]] = rows;
  }
  const expected = new Map<string, string | null>();
  for (const [section, field] of [["documents", "storage_key"], ["receipts", "storage_key"],
    ["policies", "storage_path"], ["refundProofs", "storage_key"]]) {
    for (const row of records[section]) {
      const key = row[field];
      if (typeof key !== "string" || !documentKey.test(key)) throw Error("invalid_document_key");
      const checksum = typeof row.sha256 === "string" ? row.sha256 : typeof row.original_sha256 === "string" ? row.original_sha256 : null;
      if (expected.has(key) && expected.get(key) && checksum && expected.get(key) !== checksum) throw Error("document_conflict");
      expected.set(key, checksum ?? expected.get(key) ?? null);
    }
  }
  if (expected.size > 30) throw Error("archive_too_large");
  const files: FileEntry[] = [];
  let totalBytes = 0;
  for (const [key, checksum] of [...expected].sort(([a], [b]) => a.localeCompare(b))) {
    const object = await bucket.get(key);
    if (!object || object.size < 1 || object.size > 10 * 1024 * 1024) throw Error("document_unavailable");
    totalBytes += object.size;
    if (totalBytes > 32 * 1024 * 1024) throw Error("archive_too_large");
    const bytes = await object.arrayBuffer(), sha256 = await hash(bytes);
    if (bytes.byteLength !== object.size || (checksum && checksum !== sha256)) throw Error("document_integrity");
    files.push({ key, sha256, bytes: bytes.byteLength });
  }
  const manifest: Manifest = { version: 1, request: results[0].results[0], client: results[1].results[0], records, files };
  const data = new TextEncoder().encode(JSON.stringify(manifest)).buffer;
  if (data.byteLength > 2 * 1024 * 1024) throw Error("archive_too_large");
  const sha256 = await hash(data), key = "archives/v1/" + requestId + "/" + sha256 + ".json";
  await bucket.put(key, data, { onlyIf: new Headers({ "if-none-match": "*" }), sha256,
    httpMetadata: { contentType: "application/json", contentDisposition: "attachment", cacheControl: "private, no-store" } });
  const stored = await bucket.get(key);
  if (!stored || stored.size !== data.byteLength || await hash(await stored.arrayBuffer()) !== sha256) throw Error("archive_integrity");
  await db.prepare("INSERT OR IGNORE INTO archive_snapshots(id,request_id,request_code,storage_key,sha256,file_count,actor_id) VALUES (?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), requestId, String(manifest.request.request_code), key, sha256, files.length, actor).first();
  return db.prepare("SELECT id,request_id,request_code,storage_key,sha256,file_count FROM archive_snapshots WHERE storage_key=?")
    .bind(key).first<IndexRow>();
}

async function verifiedManifest(bucket: ObjectStore, row: IndexRow): Promise<Manifest> {
  if (!validId.test(row.request_id) || !/^[0-9a-f]{64}$/.test(row.sha256) ||
      row.storage_key !== "archives/v1/" + row.request_id + "/" + row.sha256 + ".json") throw Error("invalid_archive");
  const object = await bucket.get(row.storage_key);
  if (!object || object.size > 2 * 1024 * 1024) throw Error("archive_unavailable");
  const bytes = await object.arrayBuffer();
  if (await hash(bytes) !== row.sha256) throw Error("archive_integrity");
  const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as Manifest;
  if (manifest.version !== 1 || manifest.request?.id !== row.request_id || !Array.isArray(manifest.files) ||
      manifest.files.length !== row.file_count || manifest.files.length > 30) throw Error("invalid_archive");
  return manifest;
}

export async function handleArchives(request: Request, env: Env): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const match = path.match(/^\/api\/admin\/archives\/([a-zA-Z0-9_-]{1,128})(?:\/files\/(\d{1,2}))?$/);
  if (path !== "/api/admin/archives" && !match) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_AUTH !== "true" || env.ENABLE_PREVIEW_STAFF !== "true") return fail(404, "not_found");
  if (request.method !== "GET" && request.method !== "POST" || request.method === "POST" && (!match || match[2])) return fail(405, "method_not_allowed");
  if (request.method === "POST" && (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN)) return fail(403, "origin_not_allowed");
  const db = env.DB, bucket = env.DOCUMENTS;
  if (!db || !bucket?.get || !bucket.put) return fail(503, "service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (user.role !== "admin") return fail(403, "forbidden");
    if (!match) {
      const rows = await db.prepare("SELECT id,request_id,request_code,sha256,file_count,created_at FROM archive_snapshots ORDER BY created_at DESC,id LIMIT 100").all();
      const pending = await db.prepare("SELECT id,request_code FROM insurance_requests r WHERE status='cancelled' " +
        (env.APP_ENV === "production" ? "AND EXISTS (SELECT 1 FROM uploaded_documents u WHERE u.request_id=r.id AND u.document_type='passport') " : "") +
        "AND NOT EXISTS (SELECT 1 FROM archive_snapshots a WHERE a.request_id=r.id) ORDER BY created_at,id LIMIT 100").all();
      return Response.json({ success: true, rows: rows.results, pending: pending.results }, { headers });
    }
    if (request.method === "POST") {
      if (env.APP_ENV === "production" && !await db.prepare(
        "SELECT 1 FROM uploaded_documents WHERE request_id=? AND document_type='passport'"
      ).bind(match[1]).first()) return fail(409,"documents_deferred");
      const row = await createArchive(db, bucket as ObjectStore, match[1], user.id);
      return row ? Response.json({ success: true, id: row.id }, { headers }) : fail(404, "not_found");
    }
    const row = await db.prepare("SELECT id,request_id,request_code,storage_key,sha256,file_count FROM archive_snapshots WHERE id=?")
      .bind(match[1]).first<IndexRow>();
    if (!row) return fail(404, "not_found");
    const manifest = await verifiedManifest(bucket as ObjectStore, row);
    if (match[2] !== undefined) {
      const file = manifest.files[Number(match[2])];
      if (!file || !documentKey.test(file.key) || !/^[0-9a-f]{64}$/.test(file.sha256)) return fail(404, "not_found");
      const object = await bucket.get(file.key);
      if (!object || object.size !== file.bytes || object.size > 10 * 1024 * 1024) return fail(503, "archive_integrity");
      const bytes = await object.arrayBuffer();
      if (await hash(bytes) !== file.sha256) return fail(503, "archive_integrity");
      return new Response(bytes, { headers: { ...headers, "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="document"' } });
    }
    return new Response(JSON.stringify(manifest, null, 2), { headers: { ...headers, "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="archive.json"' } });
  } catch { return fail(503, "archive_unavailable"); }
}

// Every Monday 03:00 Istanbul, process a bounded batch each quarter hour.
// This creates verified snapshots only. It never deletes live records or files.
export async function scheduledArchives(env: Env, scheduledTime: number): Promise<void> {
  const date = new Date(scheduledTime);
  if (env.APP_ENV !== "preview" || date.getUTCDay() !== 1 || date.getUTCHours() !== 0 || !env.DB || !env.DOCUMENTS?.get || !env.DOCUMENTS.put) return;
  const now = Math.floor(scheduledTime / 1000);
  const rows = await env.DB.prepare("SELECT r.id FROM insurance_requests r LEFT JOIN archive_snapshot_failures f ON f.request_id=r.id " +
    "WHERE r.status='cancelled' AND (f.retry_at IS NULL OR f.retry_at<=?) AND NOT EXISTS (SELECT 1 FROM archive_snapshots a WHERE a.request_id=r.id) " +
    "ORDER BY r.created_at,r.id LIMIT 5").bind(now).all<{ id: string }>();
  for (const row of rows.results) {
    try { await createArchive(env.DB, env.DOCUMENTS as ObjectStore, row.id, null); }
    catch {
      // A bad document must not block the rest of the queue.
      await env.DB.prepare("INSERT INTO archive_snapshot_failures(request_id,attempts,retry_at) VALUES (?,1,?) " +
        "ON CONFLICT(request_id) DO UPDATE SET attempts=attempts+1,retry_at=excluded.retry_at")
        .bind(row.id, now + 7 * 86400).first();
    }
  }
}
