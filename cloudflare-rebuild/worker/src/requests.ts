import { canServe } from "./environment.ts";
import { consume, rateKey, verifyStaff, type AuthDatabase } from "./auth.ts";
import { quoteAge } from "./quote.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface Database extends AuthDatabase {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}
export interface Bucket {
  put(key: string, value: ArrayBuffer, options: {
    onlyIf: Headers; sha256: string; httpMetadata: { contentType: string; contentDisposition: string; cacheControl: string };
  }): Promise<unknown>;
}
interface Env {
  APP_ENV: string; ENABLE_PREVIEW_REQUESTS?: string; AUTH_RATE_LIMIT_KEY?: string; DB?: Database;
  ENABLE_PREVIEW_AUTH?: string; ENABLE_PREVIEW_STAFF?: string; AUTH_ORIGIN?: string;
  DOCUMENTS?: Partial<Bucket>;
}
type Reply = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };
type DocType = "passport" | "kimlik_front" | "kimlik_back";
const types: DocType[] = ["passport", "kimlik_front", "kimlik_back"];
const mimeExtensions: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const hash = async (value: string | ArrayBuffer) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",
  typeof value === "string" ? encoder.encode(value) : value)));

export async function readBytes(request: Request, max: number): Promise<ArrayBuffer | null> {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > max)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > max) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
  if (!size) return null;
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
  return result.buffer;
}
export function matchesFile(bytes: ArrayBuffer, mime: string): boolean {
  const b = new Uint8Array(bytes);
  const signatures: Record<string, number[]> = {
    "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d],
    "image/jpeg": [0xff, 0xd8, 0xff],
    "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  };
  return !!signatures[mime] && signatures[mime].every((v, i) => b[i] === v);
}
function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function string(value: unknown, max = 120): string | null {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) return null;
  return value.trim() || null;
}
function positiveId(value: unknown): number | null {
  if ((typeof value !== "string" && typeof value !== "number") || !/^\d+$/.test(String(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
const error = (status: number, code: string): Reply => ({ status, body: { success: false, error: code } });

async function upload(request: Request, env: Env, db: Database, secret: string, now: number, partnerId?: string): Promise<Reply> {
  if (!env.DOCUMENTS?.put) return error(503, "service_unavailable");
  if (!await consume(db, secret, "request-upload-ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown"), 30, now)) {
    return error(429, "rate_limited");
  }
  const type = new URL(request.url).searchParams.get("type") as DocType;
  const mime = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!types.includes(type) || !mimeExtensions[mime]) return error(400, "invalid_document");
  let original = "";
  try { original = decodeURIComponent(request.headers.get("x-file-name") ?? ""); } catch { return error(400, "invalid_document"); }
  const name = string(original || type + "." + mimeExtensions[mime], 180);
  if (!name || /[\\/]/.test(name)) return error(400, "invalid_document");
  const bytes = await readBytes(request, 10 * 1024 * 1024);
  if (!bytes || !matchesFile(bytes, mime)) return error(400, "invalid_document");
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const key = "documents/v1/" + crypto.randomUUID();
  // Record the object key before writing so failed uploads can also be cleaned up.
  const tokenHash = await hash(token);
  const pending = db.prepare("INSERT INTO pending_documents(token_sha256,storage_key,document_type,original_file_name,mime_type,file_size,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(tokenHash, key, type, name, mime, bytes.byteLength, now + 1800, now);
  if (partnerId) await db.batch([pending, db.prepare("INSERT INTO pending_document_owners(token_sha256,partner_id) VALUES (?,?)").bind(tokenHash, partnerId)]);
  else await pending.first();
  const checksum = await hash(bytes);
  const written = await env.DOCUMENTS.put(key, bytes, {
    onlyIf: new Headers({ "if-none-match": "*" }), sha256: checksum,
    httpMetadata: { contentType: "application/octet-stream", contentDisposition: "attachment", cacheControl: "private, no-store" },
  });
  if (!written) return error(503, "upload_failed");
  await db.prepare("INSERT INTO document_integrity(storage_key,sha256) VALUES (?,?)").bind(key, checksum).first();
  return { status: 200, body: { success: true, uploadToken: token, documentType: type, expiresIn: 1800 } };
}

type PriceRow = { id: number; one_year_price_minor: number; two_year_price_minor: number };
type Existing = { id: string; request_code: string; status: string; calculated_age: number; calculated_price_minor: number; source: string; partner_id: string | null;
  has_kimlik: number; insurance_start_date: string | null; submission_fingerprint: string | null };

async function submit(request: Request, env: Env, db: Database, secret: string, now: number,
  partner?: { id: string; actor: string }): Promise<Reply> {
  if (!await consume(db, secret, "request-submit-ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown"), 8, now)) {
    return error(429, "rate_limited");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return error(400, "invalid_body");
  const bytes = await readBytes(request, 16384);
  if (!bytes) return error(400, "invalid_body");
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return error(400, "invalid_body"); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return error(400, "invalid_body");
  const body = raw as Record<string, unknown>;
  const submissionId = typeof body.submissionId === "string" ? body.submissionId : "";
  if (partner && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId)) return error(400, "invalid_submission_id");
  const p = body.payload as Record<string, unknown> | undefined;
  if (!p || typeof p !== "object" || Array.isArray(p)) return error(400, "invalid_body");
  const address = p.address as Record<string, unknown> | undefined;
  if (!address || typeof address !== "object" || Array.isArray(address)) return error(400, "invalid_address");
  const first = string(p.firstName), last = string(p.lastName), father = string(p.fatherName), nationality = string(p.nationality);
  const country = typeof p.whatsappCountryCode === "string" ? p.whatsappCountryCode.replace(/\D/g, "") : "";
  const phone = typeof p.whatsappNumber === "string" ? p.whatsappNumber.replace(/\D/g, "") : "";
  const passport = string(p.passportNumber, 64)?.replace(/\s/g, "").toUpperCase();
  const province = positiveId(address.provinceId), district = positiveId(address.districtId), neighborhood = positiveId(address.neighborhoodId);
  const street = string(address.street), building = string(address.buildingNumber, 40);
  const apartment = address.apartmentNumber ? string(address.apartmentNumber, 40) : null;
  const age = typeof p.birthDate === "string" ? quoteAge(p.birthDate) : null;
  const duration = p.duration;
  const hasKimlik = p.hasKimlik;
  const kimlik = typeof p.kimlikNumber === "string" ? p.kimlikNumber.replace(/\D/g, "") : "";
  const language = p.preferredLanguage === "en" || p.preferredLanguage === "tr" ? p.preferredLanguage : "fr";
  const today = new Date(now * 1000 + 3 * 3600000).toISOString().slice(0, 10); // Istanbul
  if (!first || !last || !father || !nationality || !passport || !province || !district || !neighborhood || !street || !building ||
      !/^\d{1,5}$/.test(country) || !/^\d{4,20}$/.test(phone) || age === null ||
      (p.gender !== "male" && p.gender !== "female") || (duration !== 1 && duration !== 2) || typeof hasKimlik !== "boolean") {
    return error(400, "invalid_payload");
  }
  if (hasKimlik ? !/^\d{11}$/.test(kimlik) || !validDate(p.kimlikExpirationDate) :
      !validDate(p.insuranceStartDate) || p.insuranceStartDate < today) return error(400, "invalid_period");
  const docs = body.documents;
  if (!Array.isArray(docs) || docs.length !== (hasKimlik ? 3 : 1)) return error(400, "invalid_documents");
  const checked: { type: DocType; digest: string }[] = [];
  for (const doc of docs) {
    if (!doc || typeof doc !== "object" || !types.includes(doc.documentType) ||
        typeof doc.uploadToken !== "string" || !/^[0-9a-f]{64}$/.test(doc.uploadToken) ||
        checked.some(d => d.type === doc.documentType)) return error(400, "invalid_documents");
    checked.push({ type: doc.documentType, digest: await hash(doc.uploadToken) });
  }
  if (!checked.some(d => d.type === "passport") || (hasKimlik && types.some(t => !checked.some(d => d.type === t)))) {
    return error(400, "invalid_documents");
  }
  const price = partner
    ? await db.prepare("SELECT id,one_year_price_minor,two_year_price_minor FROM partner_price_ranges WHERE partner_id=? AND is_active=1 AND minimum_age<=? AND maximum_age>=? LIMIT 2")
      .bind(partner.id, age, age).all<PriceRow>()
    : await db.prepare("SELECT id, one_year_price_minor, two_year_price_minor FROM insurance_price_ranges WHERE is_active=1 AND minimum_age<=? AND maximum_age>=? LIMIT 2")
      .bind(age, age).all<PriceRow>();
  if (price.results.length !== 1) return error(400, "price_unavailable");
  const grid = price.results[0], minor = duration === 1 ? grid.one_year_price_minor : grid.two_year_price_minor;
  if (!Number.isSafeInteger(minor) || minor <= 0) return error(503, "service_unavailable");
  const normalized = [first, last, father, p.birthDate, p.gender, nationality, country, phone, province, district, neighborhood,
    street, building, apartment, passport, hasKimlik, hasKimlik ? kimlik : null,
    hasKimlik ? p.kimlikExpirationDate : null, hasKimlik ? null : p.insuranceStartDate, duration];
  const normalizedFields = normalized.map(v => typeof v === "string" ? v.toLocaleUpperCase("fr-FR").replace(/\s+/g, " ") : v);
  const fingerprint = await rateKey(secret, partner
    ? "partner-fingerprint:" + partner.id + JSON.stringify([normalizedFields, checked.map(d => [d.type, d.digest]).sort()])
    : "direct-fingerprint:" + JSON.stringify(normalizedFields));
  const previousSubmission = async () => partner ? db.prepare(
    "SELECT o.actor_id,o.fingerprint,r.id,r.request_code,r.status,r.calculated_age,r.calculated_price_minor,r.has_kimlik,r.insurance_start_date,r.submission_fingerprint,r.source,r.partner_id " +
    "FROM partner_submission_operations o JOIN insurance_requests r ON r.id=o.request_id WHERE o.partner_id=? AND o.submission_id=?"
  ).bind(partner.id, submissionId).first<Existing & { actor_id: string; fingerprint: string }>() : null;
  const period = hasKimlik ? p.kimlikExpirationDate : p.insuranceStartDate;
  const claims = [await rateKey(secret, "insurance-passport:" + JSON.stringify([passport, duration, period]))];
  if (hasKimlik) claims.push(await rateKey(secret, "insurance-kimlik:" + JSON.stringify([kimlik, duration, period])));
  const existing = async (): Promise<Existing | null> => {
    for (const claim of claims) {
      const row = await db.prepare("SELECT r.id,r.request_code,r.status,r.calculated_age,r.calculated_price_minor,r.has_kimlik,r.insurance_start_date,r.submission_fingerprint,r.source,r.partner_id FROM request_identity_claims c JOIN insurance_requests r ON r.id=c.request_id WHERE c.identity_key=?")
        .bind(claim).first<Existing>();
      if (row) return row;
    }
    return null;
  };
  const reuse = (row: Existing): Reply => row.source === (partner ? "partner" : "direct") && row.partner_id === (partner?.id ?? null) &&
    row.submission_fingerprint === fingerprint ? {
    status: 200, body: { success: true, reused: true, requestId: row.id, requestCode: row.request_code, status: row.status,
      calculatedAge: row.calculated_age, calculatedPrice: row.calculated_price_minor / 100,
      hasKimlik: row.has_kimlik === 1, insuranceStartDate: row.insurance_start_date },
  } : error(409, "duplicate_request");
  const previous = await previousSubmission();
  if (previous) return previous.actor_id === partner!.actor && previous.fingerprint === fingerprint ? reuse(previous) : error(409, "duplicate_request");
  const duplicate = await existing();
  if (duplicate) return reuse(duplicate);
  const id = crypto.randomUUID(), client = crypto.randomUUID();
  const code = "IF-" + new Date(now * 1000).getUTCFullYear() + "-" + crypto.randomUUID().slice(0, 8).toUpperCase();
  const statements: Statement[] = [
    // An address always comes from the server catalogue. Materialize the FK
    // row in the same transaction as the client, including partner requests.
    db.prepare("INSERT INTO neighborhoods(id,external_id,district_id,name) " +
      "SELECT id,external_id,district_id,name FROM neighborhoods_catalog WHERE district_id=? AND id=? " +
      "AND NOT EXISTS (SELECT 1 FROM neighborhoods WHERE id=?)")
      .bind(district, neighborhood, neighborhood),
    db.prepare("INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,province_id,district_id,neighborhood_id,street,building_number,apartment_number) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(client, last.toLocaleUpperCase("fr-FR"), first.toLocaleUpperCase("fr-FR"), father.toLocaleUpperCase("fr-FR"), p.birthDate,
        p.gender, nationality, country, phone, province, district, neighborhood, street, building, apartment),
    db.prepare("INSERT INTO insurance_requests(id,request_code,client_id,kimlik_number,kimlik_expiration_date,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,insurance_start_date,preferred_language,source,partner_id,submission_fingerprint,quote_nationality) VALUES (?,?,?,?,?,?,?,?," +
      (partner ? "(SELECT CASE WHEN ?=1 THEN one_year_price_minor ELSE two_year_price_minor END FROM partner_price_ranges WHERE id=? AND is_active=1 AND minimum_age<=? AND maximum_age>=? AND one_year_price_minor=? AND two_year_price_minor=? AND partner_id=? AND EXISTS (SELECT 1 FROM partners WHERE id=? AND auth_user_id=? AND is_active=1))" :
        "(SELECT CASE WHEN ?=1 THEN one_year_price_minor ELSE two_year_price_minor END FROM insurance_price_ranges WHERE id=? AND is_active=1 AND minimum_age<=? AND maximum_age>=? AND one_year_price_minor=? AND two_year_price_minor=?)") +
      ",'waiting_payment',?,?,?,?,?,?,?)")
      .bind(id, code, client, hasKimlik ? kimlik : null, hasKimlik ? p.kimlikExpirationDate : null, passport, duration, age,
        duration, grid.id, age, age, grid.one_year_price_minor, grid.two_year_price_minor,
        ...(partner ? [partner.id, partner.id, partner.actor] : []),
        hasKimlik ? 1 : 0, hasKimlik ? null : p.insuranceStartDate, language, partner ? "partner" : "direct", partner?.id ?? null, fingerprint, nationality),
    ...claims.map(claim => db.prepare("INSERT INTO request_identity_claims(identity_key,request_id) VALUES (?,?)").bind(claim, id)),
    ...checked.map(doc => db.prepare(
      "INSERT INTO uploaded_documents(id,request_id,document_type,storage_key,original_file_name,mime_type,file_size) VALUES (?,?,?," +
      "(SELECT storage_key FROM pending_documents WHERE token_sha256=? AND document_type=? AND expires_at>? AND " +
      (partner ? "EXISTS (SELECT 1 FROM pending_document_owners o WHERE o.token_sha256=pending_documents.token_sha256 AND o.partner_id=?)" :
        "NOT EXISTS (SELECT 1 FROM pending_document_owners o WHERE o.token_sha256=pending_documents.token_sha256)") + ")," +
      "(SELECT original_file_name FROM pending_documents WHERE token_sha256=?)," +
      "(SELECT mime_type FROM pending_documents WHERE token_sha256=?),(SELECT file_size FROM pending_documents WHERE token_sha256=?))"
    ).bind(crypto.randomUUID(), id, doc.type, doc.digest, doc.type, now, ...(partner ? [partner.id] : []), doc.digest, doc.digest, doc.digest)),
    db.prepare("INSERT INTO request_activity(id,request_id,action) VALUES (?,?,'request_created')").bind(crypto.randomUUID(), id),
    ...(partner ? [
      db.prepare("INSERT INTO partner_submission_operations(partner_id,submission_id,actor_id,fingerprint,request_id) VALUES (?,?,?,?,?)")
        .bind(partner.id, submissionId, partner.actor, fingerprint, id),
      db.prepare("DELETE FROM partner_request_drafts WHERE partner_id=?").bind(partner.id),
    ] : []),
  ];
  try { await db.batch(statements); }
  catch {
    const replay = await previousSubmission();
    if (replay) return replay.actor_id === partner!.actor && replay.fingerprint === fingerprint ? reuse(replay) : error(409, "duplicate_request");
    const concurrent = await existing();
    return concurrent ? reuse(concurrent) : error(409, "invalid_or_used_document_or_address");
  }
  return { status: 201, body: { success: true, reused: false, requestId: id, requestCode: code, status: "waiting_payment",
    calculatedAge: age, calculatedPrice: minor / 100, hasKimlik, insuranceStartDate: hasKimlik ? null : p.insuranceStartDate } };
}

export async function handleRequests(request: Request, env: Env): Promise<Reply | null> {
  const path = new URL(request.url).pathname;
  const partnerRoute = path === "/api/partner/requests" || path === "/api/partner/requests/upload";
  if (partnerRoute && request.method === "GET" && path === "/api/partner/requests") return null;
  if (path !== "/api/requests" && path !== "/api/requests/upload" && !partnerRoute) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_REQUESTS !== "true") return error(404, "not_found");
  if (request.method !== "POST") return { ...error(405, "method_not_allowed"), headers: { allow: "POST, OPTIONS" } };
  const db = env.DB, secret = env.AUTH_RATE_LIMIT_KEY;
  if (!db || !secret || !/^[0-9a-f]{64}$/.test(secret)) return error(503, "service_unavailable");
  const now = Math.floor(Date.now() / 1000);
  try {
    let partner: { id: string; actor: string } | undefined;
    if (partnerRoute) {
      if (env.ENABLE_PREVIEW_AUTH !== "true" || env.ENABLE_PREVIEW_STAFF !== "true" ||
          !env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN) return error(403, "origin_not_allowed");
      const user = await verifyStaff(request, db, true);
      if (!user) return error(401, "unauthenticated");
      if (user.role !== "partner") return error(403, "forbidden");
      const profile = await db.prepare("SELECT id FROM partners WHERE auth_user_id=? AND is_active=1").bind(user.id).first<{ id: string }>();
      if (!profile) return error(403, "forbidden");
      partner = { id: profile.id, actor: user.id };
    }
    return path.endsWith("/upload") ? await upload(request, env, db, secret, now, partner?.id) : await submit(request, env, db, secret, now, partner);
  }
  catch { return error(503, "service_unavailable"); }
}
