import { canServe } from "./environment.ts";
import { consume, type AuthDatabase } from "./auth.ts";
import { isPrivateDocumentKey } from "./document-key.ts";

interface TrackingStatement {
  bind(...values: unknown[]): TrackingStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface TrackingDatabase extends AuthDatabase {
  prepare(sql: string): TrackingStatement;
}
interface TrackingEnv {
  APP_ENV: string;
  ENABLE_PREVIEW_TRACKING?: string;
  AUTH_RATE_LIMIT_KEY?: string;
  DB?: TrackingDatabase;
}
type Reply = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };
type RequestRow = {
  id: string; request_code: string; status: string; calculated_price_minor: number;
  insurance_duration_years: number; created_at: string; updated_at: string;
  first_name: string; last_name: string;
};
type PaymentRow = { status: string; submitted_at: string | null; verified_at: string | null; rejection_reason: string | null };
type PolicyRow = { policy_year: number; policy_number: string | null; issue_date: string | null;
  expiration_date: string | null; uploaded_at: string | null; storage_path: string };

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 2048) { await reader.cancel(); return null; }
      text += decoder.decode(part.value, { stream: true });
    }
    const body: unknown = JSON.parse(text + decoder.decode());
    return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function handleTracking(request: Request, env: TrackingEnv): Promise<Reply | null> {
  if (new URL(request.url).pathname !== "/api/tracking") return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_TRACKING !== "true") return { status: 404, body: { error: "not_found" } };
  if (request.method !== "POST") return { status: 405, body: { error: "method_not_allowed" }, headers: { allow: "POST, OPTIONS" } };
  const db = env.DB, secret = env.AUTH_RATE_LIMIT_KEY;
  if (!db || !secret || !/^[0-9a-f]{64}$/.test(secret)) return { status: 503, body: { error: "service_unavailable" } };
  const now = Math.floor(Date.now() / 1000);
  const limited = (): Reply => ({ status: 429, body: { error: "rate_limited" }, headers: { "retry-after": String(600 - now % 600) } });
  try {
    if (!await consume(db, secret, "tracking-ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown"), 30, now)) return limited();
    const body = await readBody(request);
    if (!body || typeof body.requestCode !== "string" || typeof body.whatsappCountryCode !== "string" ||
        typeof body.whatsappNumber !== "string") return { status: 400, body: { error: "invalid_body" } };
    const code = body.requestCode.trim().toUpperCase();
    const country = body.whatsappCountryCode.replace(/\D/g, "");
    const phone = body.whatsappNumber.replace(/\D/g, "");
    if (!/^[A-Z0-9-]{1,64}$/.test(code) || !/^\d{1,5}$/.test(country) || !/^\d{4,20}$/.test(phone)) {
      return { status: 400, body: { error: "invalid_body" } };
    }
    if (!await consume(db, secret, "tracking-code:" + code, 30, now)) return limited();
    if (!await consume(db, secret, "tracking-identity:" + code + "|" + country + "|" + phone, 10, now)) return limited();
    const row = await db.prepare(
      "SELECT r.id, r.request_code, r.status, r.calculated_price_minor, r.insurance_duration_years, " +
      "r.created_at, r.updated_at, c.first_name, c.last_name FROM insurance_requests r " +
      "JOIN clients c ON c.id = r.client_id WHERE r.request_code = ? AND r.source = 'direct' " +
      "AND c.whatsapp_country_code = ? AND c.whatsapp_number = ?"
    ).bind(code, country, phone).first<RequestRow>();
    if (!row) return { status: 404, body: { error: "not_found" } };
    if (!Number.isSafeInteger(row.calculated_price_minor) || row.calculated_price_minor < 0 ||
        ![1, 2].includes(row.insurance_duration_years)) throw new Error("invalid_request");
    const payment = await db.prepare(
      "SELECT status, submitted_at, verified_at, rejection_reason FROM payments WHERE request_id = ?"
    ).bind(row.id).first<PaymentRow>();
    const policies = await db.prepare(
      "SELECT policy_year, policy_number, issue_date, expiration_date, uploaded_at, storage_path " +
      "FROM insurance_policies WHERE request_id = ? ORDER BY policy_year"
    ).bind(row.id).all<PolicyRow>();
    const years = Array.from({ length: row.insurance_duration_years }, (_, index) => {
      const published = row.status === "policy_available";
      const policy = published ? policies.results.find(p => p.policy_year === index + 1) : undefined;
      const available = !!policy && isPrivateDocumentKey(policy.storage_path);
      return { policyYear: index + 1, available, temporarilyUnavailable: published && !available,
        policyNumber: policy?.policy_number ?? null,
        issueDate: policy?.issue_date ?? null, expirationDate: policy?.expiration_date ?? null, uploadedAt: policy?.uploaded_at ?? null };
    });
    const reference = years.find(p => p.available);
    return { status: 200, body: {
      success: true,
      request: { requestCode: row.request_code, status: row.status, calculatedPrice: row.calculated_price_minor / 100,
        durationYears: row.insurance_duration_years, createdAt: row.created_at, updatedAt: row.updated_at },
      client: { firstName: row.first_name, lastName: row.last_name },
      payment: payment ? { status: payment.status, submittedAt: payment.submitted_at,
        verifiedAt: payment.verified_at, rejectionReason: payment.rejection_reason } : null,
      policy: { available: years.every(p => p.available), policyNumber: reference?.policyNumber ?? null,
        issueDate: reference?.issueDate ?? null, expirationDate: reference?.expirationDate ?? null, uploadedAt: reference?.uploadedAt ?? null },
      policies: years,
    } };
  } catch {
    return { status: 503, body: { error: "service_unavailable" } };
  }
}
