import { canServe } from "./environment.ts";
import { consume, verifyStaff, type AuthDatabase } from "./auth.ts";
import { matchesFile, readBytes, type Bucket } from "./requests.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
}
interface Database extends AuthDatabase { prepare(sql: string): Statement }
interface Env {
  APP_ENV: string; ENABLE_PREVIEW_PAYMENTS?: string; ENABLE_PREVIEW_AUTH?: string;
  AUTH_ORIGIN?: string; AUTH_RATE_LIMIT_KEY?: string; DB?: Database; DOCUMENTS?: Partial<Bucket>;
}
type Reply = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };
type Dossier = { id: string; request_code: string; status: string; assigned_agent_id: string | null };
type Receipt = { id: string; request_id: string; sha256: string; original_file_name: string; mime_type: string; state: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
const text = (value: unknown, max: number): string => typeof value === "string" && value.length <= max &&
  !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : "";
const digest = async (value: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", value)),
  b => b.toString(16).padStart(2, "0")).join("");

async function receipt(request: Request, env: Env, db: Database, partnerRequestId?: string): Promise<Reply> {
  const secret = env.AUTH_RATE_LIMIT_KEY;
  if (!secret || !/^[0-9a-f]{64}$/.test(secret) || !env.DOCUMENTS?.put) return fail(503, "service_unavailable");
  const now = Math.floor(Date.now() / 1000);
  if (!await consume(db, secret, "receipt-ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown"), 10, now)) return fail(429, "rate_limited");
  let partnerId: string | null = null, partnerUserId: string | null = null;
  if (partnerRequestId) {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (user.role !== "partner") return fail(403, "forbidden");
    const partner = await db.prepare("SELECT id FROM partners WHERE auth_user_id=? AND is_active=1").bind(user.id).first<{ id: string }>();
    if (!partner) return fail(403, "forbidden");
    partnerId = partner.id;
    partnerUserId = user.id;
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data;\s*boundary=/i.test(contentType)) return fail(400, "invalid_body");
  const bytes = await readBytes(request, 10 * 1024 * 1024 + 8192);
  if (!bytes) return fail(400, "invalid_body");
  let form: FormData;
  try { form = await new Response(bytes, { headers: { "content-type": contentType } }).formData(); }
  catch { return fail(400, "invalid_body"); }
  const operation = text(form.get("operationId"), 36);
  const code = text(form.get("requestCode"), 64).toUpperCase();
  const country = text(form.get("whatsappCountryCode"), 12).replace(/\D/g, "");
  const phone = text(form.get("whatsappNumber"), 30).replace(/\D/g, "");
  const file = form.get("file");
  if (!uuid.test(operation) || !file || typeof file === "string" || file.size < 1 || file.size > 10485760 ||
      !["application/pdf", "image/jpeg", "image/png"].includes(file.type)) return fail(400, "invalid_document");
  const name = text(file.name, 180);
  if (!name || /[\\/]/.test(name)) return fail(400, "invalid_document");
  let dossier: Dossier | null;
  if (partnerRequestId) {
    dossier = await db.prepare("SELECT id,request_code,status,assigned_agent_id FROM insurance_requests WHERE id=? AND source='partner' AND partner_id=?")
      .bind(partnerRequestId, partnerId).first<Dossier>();
  } else {
    if (!/^[A-Z0-9-]{1,64}$/.test(code) || !/^\d{1,5}$/.test(country) || !/^\d{4,20}$/.test(phone)) return fail(400, "invalid_body");
    if (!await consume(db, secret, "receipt-identity:" + code + "|" + country + "|" + phone, 5, now)) return fail(429, "rate_limited");
    dossier = await db.prepare("SELECT r.id,r.request_code,r.status,r.assigned_agent_id FROM insurance_requests r JOIN clients c ON c.id=r.client_id " +
      "WHERE r.source='direct' AND r.request_code=? AND c.whatsapp_country_code=? AND c.whatsapp_number=?")
      .bind(code, country, phone).first<Dossier>();
  }
  if (!dossier) return fail(404, "not_found");
  const data = await file.arrayBuffer();
  if (!matchesFile(data, file.type)) return fail(400, "invalid_document");
  const sha = await digest(data);
  const prior = await db.prepare("SELECT id,request_id,sha256,original_file_name,mime_type,state FROM payment_receipt_objects WHERE id=?")
    .bind(operation).first<Receipt>();
  if (prior) {
    if (prior.request_id !== dossier.id || prior.sha256 !== sha || prior.original_file_name !== name || prior.mime_type !== file.type) return fail(409, "operation_conflict");
    return prior.state === "adopted" ? { status: 200, body: { success: true, status: "payment_review", requestId: dossier.id, requestCode: dossier.request_code } }
      : fail(409, "operation_in_progress");
  }
  if (!["waiting_payment", "payment_rejected"].includes(dossier.status)) return fail(409, "payment_state_changed");
  const key = "documents/v1/" + crypto.randomUUID();
  try {
    await db.prepare("INSERT INTO payment_receipt_objects(id,request_id,storage_key,sha256,original_file_name,mime_type,file_size,state,expires_at,created_at) VALUES (?,?,?,?,?,?,?,'staged',?,?) RETURNING id")
      .bind(operation, dossier.id, key, sha, name, file.type, file.size, now + 1800, now).first();
  } catch { return fail(409, "operation_conflict"); }
  const written = await env.DOCUMENTS.put(key, data, { onlyIf: new Headers({ "if-none-match": "*" }), sha256: sha,
    httpMetadata: { contentType: "application/octet-stream", contentDisposition: "attachment", cacheControl: "private, no-store" } });
  if (!written) return fail(503, "upload_failed");
  // Recheck ownership at the point of adoption as well as the state in the trigger.
  const ownership = partnerRequestId
    ? "EXISTS (SELECT 1 FROM insurance_requests r JOIN partners p ON p.id=r.partner_id JOIN auth_identities i ON i.id=p.auth_user_id " +
      "WHERE r.id=payment_receipt_objects.request_id AND r.source='partner' AND p.id=? AND p.auth_user_id=? " +
      "AND p.is_active=1 AND i.is_active=1 AND i.role='partner')"
    : "EXISTS (SELECT 1 FROM insurance_requests r JOIN clients c ON c.id=r.client_id WHERE r.id=payment_receipt_objects.request_id AND r.source='direct' AND r.request_code=? AND c.whatsapp_country_code=? AND c.whatsapp_number=?)";
  try {
    const adopted = await db.prepare("UPDATE payment_receipt_objects SET state='adopted' WHERE id=? AND state='staged' AND expires_at>unixepoch() AND " + ownership + " RETURNING id")
      .bind(operation, ...(partnerRequestId ? [partnerId, partnerUserId] : [code, country, phone])).first();
    if (!adopted) return fail(409, "payment_state_changed");
  } catch { return fail(409, "payment_state_changed"); }
  return { status: 200, body: { success: true, status: "payment_review", requestId: dossier.id, requestCode: dossier.request_code } };
}

async function decision(request: Request, db: Database, id: string): Promise<Reply> {
  const user = await verifyStaff(request, db, true);
  if (!user) return fail(401, "unauthenticated");
  if (!["admin", "agent"].includes(user.role)) return fail(403, "forbidden");
  const dossier = await db.prepare("SELECT id,request_code,status,assigned_agent_id FROM insurance_requests WHERE id=?").bind(id).first<Dossier>();
  if (!dossier) return fail(404, "not_found");
  if (user.role === "agent" && dossier.assigned_agent_id !== user.id) return fail(403, "forbidden");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail(400, "invalid_body");
  const raw = await readBytes(request, 20000);
  if (!raw) return fail(400, "invalid_body");
  let body: Record<string, unknown>;
  try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)); } catch { return fail(400, "invalid_body"); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "invalid_body");
  const operation = text(body.operationId, 36), payment = text(body.paymentId, 36), submitted = text(body.paymentSubmittedAt, 40);
  const action = body.action, reason = action === "reject_payment" ? text(body.rejectionReason, 4000) : "";
  if (!uuid.test(operation) || !/^[a-f0-9-]{32,36}$/i.test(payment) || !/^\d{4}-\d{2}-\d{2}T/.test(submitted) ||
      !Number.isFinite(Date.parse(submitted)) || (action !== "confirm_payment" && action !== "reject_payment") ||
      (action === "reject_payment" && !reason)) return fail(400, "invalid_body");
  const previous = await db.prepare("SELECT request_id,payment_id,actor_id,submitted_at,action,reason FROM payment_decision_operations WHERE id=?")
    .bind(operation).first<{ request_id: string; payment_id: string; actor_id: string; submitted_at: string; action: string; reason: string }>();
  const result = { success: true, action, status: action === "confirm_payment" ? "payment_confirmed" : "payment_rejected" };
  if (previous) {
    if (previous.request_id !== id || previous.payment_id !== payment || previous.actor_id !== user.id ||
        previous.submitted_at !== submitted || previous.action !== action || previous.reason !== reason) return fail(409, "operation_conflict");
    return { status: 200, body: result };
  }
  try {
    await db.prepare("INSERT INTO payment_decision_operations(id,request_id,payment_id,actor_id,submitted_at,action,reason) VALUES (?,?,?,?,?,?,?) RETURNING id")
      .bind(operation, id, payment, user.id, submitted, action, reason).first();
  } catch { return fail(409, "payment_state_changed"); }
  return { status: 200, body: result };
}

export async function handlePayments(request: Request, env: Env): Promise<Reply | null> {
  const path = new URL(request.url).pathname;
  const partner = path.match(/^\/api\/partner\/requests\/([a-zA-Z0-9_-]{1,128})\/payment$/);
  const admin = path.match(/^\/api\/admin\/requests\/([a-zA-Z0-9_-]{1,128})\/status$/);
  if (path !== "/api/tracking/payment-receipt" && !partner && !admin) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_PAYMENTS !== "true") return fail(404, "not_found");
  if (request.method !== "POST" && !(admin && request.method === "PATCH")) return fail(405, "method_not_allowed");
  if ((partner || admin) && (env.ENABLE_PREVIEW_AUTH !== "true" || !env.AUTH_ORIGIN ||
      request.headers.get("origin") !== env.AUTH_ORIGIN)) return fail(403, "origin_not_allowed");
  if (!env.DB) return fail(503, "service_unavailable");
  try { return admin ? await decision(request, env.DB, admin[1]) : await receipt(request, env, env.DB, partner?.[1]); }
  catch { return fail(503, "service_unavailable"); }
}
