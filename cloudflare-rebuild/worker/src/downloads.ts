import { consume, verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
}
interface Database extends AuthDatabase { prepare(sql: string): Statement }
export interface DownloadBucket { get(key: string): Promise<{ body: ReadableStream; size: number; arrayBuffer(): Promise<ArrayBuffer> } | null> }
interface Env {
  APP_ENV: string; ENABLE_PREVIEW_DOWNLOADS?: string; ENABLE_PREVIEW_AUTH?: string; ENABLE_PREVIEW_ACCOUNTING?: string;
  AUTH_ORIGIN?: string; AUTH_RATE_LIMIT_KEY?: string; DB?: Database; DOCUMENTS?: Partial<DownloadBucket>;
}
type FileRow = { storage_key: string; original_file_name: string };
const keyPattern = /^documents\/v1\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const failure = (status: number) => Response.json({ error: status === 404 ? "not_found" : "unavailable" }, {
  status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" }
});
async function download(bucket: DownloadBucket, key: string, filename: string): Promise<Response> {
  if (!keyPattern.test(key)) return failure(404);
  const object = await bucket.get(key);
  if (!object) return failure(404);
  const safe = filename.replace(/[\u0000-\u001f\u007f/\\"]/g, "_").slice(0, 180) || "document";
  return new Response(object.body, { headers: { "content-type": "application/octet-stream",
    "content-length": String(object.size), "content-disposition": "attachment; filename=\"document\"; filename*=UTF-8''" + encodeURIComponent(safe),
    "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } });
}

export async function handleDownloads(request: Request, env: Env): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const staff = path.match(/^\/api\/(admin|partner)\/requests\/([a-zA-Z0-9_-]{1,128})\/(?:documents\/([a-zA-Z0-9_-]{1,128})|(payment-receipt)|policies\/([a-zA-Z0-9_-]{1,128}))$/);
  const publicPolicy = path === "/api/tracking/policy";
  const refundProof = path.match(/^\/api\/admin\/accounting\/refunds\/([a-zA-Z0-9_-]{1,128})\/proof$/);
  if (!staff && !publicPolicy && !refundProof) return null;
  if (env.APP_ENV !== "preview" || env.ENABLE_PREVIEW_DOWNLOADS !== "true") return failure(404);
  const db = env.DB, bucket = env.DOCUMENTS, secret = env.AUTH_RATE_LIMIT_KEY;
  if (!db || !bucket?.get) return failure(503);
  try {
    let row: FileRow | null = null;
    if (refundProof) {
      if (request.method !== "GET") return failure(405);
      if (env.ENABLE_PREVIEW_AUTH !== "true" || env.ENABLE_PREVIEW_ACCOUNTING !== "true") return failure(404);
      const user = await verifyStaff(request, db, true);
      if (!user) return failure(401);
      if (user.role !== "admin") return failure(403);
      row = await db.prepare("SELECT o.storage_key,'refund-proof' AS original_file_name FROM client_refunds f " +
        "JOIN refund_proof_objects o ON o.id=f.proof_object_id WHERE f.id=? AND o.state='adopted'")
        .bind(refundProof[1]).first<FileRow>();
    } else if (staff) {
      if (request.method !== "GET") return failure(405);
      if (env.ENABLE_PREVIEW_AUTH !== "true") return failure(404);
      const user = await verifyStaff(request, db, true);
      if (!user) return failure(401);
      const [, area, requestId, documentId, receipt, policyId] = staff;
      let allowed: { id: string } | null;
      if (area === "partner") {
        if (user.role !== "partner") return failure(403);
        if (policyId) {
          // Check ownership and publication at download time, even for a previously valid link.
          const policy = await db.prepare("SELECT f.storage_path AS storage_key FROM insurance_policies f " +
            "JOIN insurance_requests r ON r.id=f.request_id JOIN partners p ON p.id=r.partner_id " +
            "WHERE f.id=? AND r.id=? AND r.source='partner' AND p.auth_user_id=? AND p.is_active=1 " +
            "AND r.status='policy_available' AND f.policy_year<=r.insurance_duration_years")
            .bind(policyId, requestId, user.id).first<{ storage_key: string }>();
          return policy ? await download({ get: key => bucket.get!(key) }, policy.storage_key, "policy.pdf") : failure(404);
        }
        allowed = await db.prepare("SELECT r.id FROM insurance_requests r JOIN partners p ON p.id=r.partner_id " +
          "WHERE r.id=? AND r.source='partner' AND p.auth_user_id=? AND p.is_active=1").bind(requestId, user.id).first();
      } else {
        if (!["admin", "agent"].includes(user.role)) return failure(403);
        allowed = await db.prepare("SELECT id FROM insurance_requests WHERE id=? AND (?='admin' OR assigned_agent_id IS NULL OR assigned_agent_id=?)")
          .bind(requestId, user.role, user.id).first();
      }
      if (!allowed) return failure(404);
      if (documentId) row = await db.prepare("SELECT storage_key,original_file_name FROM uploaded_documents WHERE id=? AND request_id=?")
        .bind(documentId, requestId).first<FileRow>();
      else if (receipt) row = await db.prepare("SELECT o.storage_key,o.original_file_name FROM payments p JOIN payment_receipt_current c ON c.payment_id=p.id " +
        "JOIN payment_receipt_objects o ON o.id=c.receipt_object_id WHERE p.request_id=? AND o.state='adopted'").bind(requestId).first<FileRow>();
      else if (policyId) row = await db.prepare("SELECT storage_path AS storage_key,'policy.pdf' AS original_file_name FROM insurance_policies WHERE id=? AND request_id=?")
        .bind(policyId, requestId).first<FileRow>();
    } else {
      if (request.method !== "POST") return failure(405);
      if (!secret || !/^[0-9a-f]{64}$/.test(secret)) return failure(503);
      const now = Math.floor(Date.now() / 1000);
      if (!await consume(db, secret, "policy-ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown"), 20, now)) return failure(429);
      const bytes = await readBytes(request, 2048);
      if (!bytes) return failure(400);
      let body: Record<string, unknown>;
      try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return failure(400); }
      if (!body || typeof body !== "object" || typeof body.requestCode !== "string" ||
          typeof body.whatsappCountryCode !== "string" || typeof body.whatsappNumber !== "string" ||
          (body.policyYear !== 1 && body.policyYear !== 2)) return failure(400);
      const code = body.requestCode.trim().toUpperCase(), country = body.whatsappCountryCode.replace(/\D/g, ""), phone = body.whatsappNumber.replace(/\D/g, "");
      if (!/^[A-Z0-9-]{1,64}$/.test(code) || !/^\d{1,5}$/.test(country) || !/^\d{4,20}$/.test(phone)) return failure(400);
      if (!await consume(db, secret, "policy-identity:" + code + "|" + country + "|" + phone, 8, now)) return failure(429);
      row = await db.prepare("SELECT p.storage_path AS storage_key,'policy.pdf' AS original_file_name FROM insurance_policies p " +
        "JOIN insurance_requests r ON r.id=p.request_id JOIN clients c ON c.id=r.client_id WHERE r.source='direct' AND r.status='policy_available' " +
        "AND r.request_code=? AND c.whatsapp_country_code=? AND c.whatsapp_number=? AND p.policy_year=? AND p.policy_year<=r.insurance_duration_years")
        .bind(code, country, phone, body.policyYear).first<FileRow>();
    }
    return row ? await download({ get: key => bucket.get!(key) }, row.storage_key, row.original_file_name) : failure(404);
  } catch { return failure(503); }
}
