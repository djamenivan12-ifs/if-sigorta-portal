import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes, matchesFile, type Bucket } from "./requests.ts";
import { summary, refundable } from "./accounting-summary.ts";

interface Statement { bind(...values: unknown[]): Statement; first<T = unknown>(): Promise<T | null>; all<T = unknown>(): Promise<{ results: T[] }> }
interface Database extends AuthDatabase { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown[]> }
interface Env {
  APP_ENV: string; ENABLE_PREVIEW_ACCOUNTING?: string; ENABLE_PREVIEW_AUTH?: string; AUTH_ORIGIN?: string;
  DB?: Database; DOCUMENTS?: Partial<Bucket>;
}
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });
const id = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(v);
const operation = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const text = (v: unknown, max: number) => typeof v === "string" && v.trim().length <= max ? v.trim() : "";
function date(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
function minor(v: unknown): number | null {
  if (typeof v !== "number" && typeof v !== "string") return null;
  const s = String(v).replace(",", ".");
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  const n = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(n) && n > 0 && n <= 99999999999 ? n : null;
}
async function json(request: Request): Promise<Record<string, unknown> | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  const bytes = await readBytes(request, 20000);
  if (!bytes) return null;
  try {
    const body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch { return null; }
}
const sha256 = async (b: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b)), n => n.toString(16).padStart(2, "0")).join("");

export async function handleAccounting(request: Request, env: Env): Promise<Reply | null> {
  const path = new URL(request.url).pathname;
  const match = path.match(/^\/api\/admin\/accounting\/(insurance-deposits|insurance-withdrawals|refunds|summary|refundable)$/);
  if (!match) return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_ACCOUNTING !== "true" || env.ENABLE_PREVIEW_AUTH !== "true") return fail(404, "not_found");
  if (!["GET", "POST", "PATCH"].includes(request.method)) return fail(405, "method_not_allowed");
  if (["summary","refundable"].includes(match[1]) && request.method !== "GET") return fail(405,"method_not_allowed");
  if (request.method !== "GET" && (!env.AUTH_ORIGIN || request.headers.get("origin") !== env.AUTH_ORIGIN)) return fail(403, "origin_not_allowed");
  const db = env.DB;
  if (!db) return fail(503, "service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (user.role !== "admin") return fail(403, "forbidden");
    const kind = match[1];
    if (request.method === "GET") {
      const url = new URL(request.url), raw = url.searchParams.get("offset") ?? "0";
      if(kind==="summary")return await summary(db,url.searchParams);
      if(kind==="refundable")return await refundable(db,url.searchParams);
      if (!/^\d{1,6}$/.test(raw)) return fail(400, "invalid_pagination");
      const offset = Number(raw);
      const query = kind === "refunds"
        ? "SELECT f.*,r.request_code,v.voided_at,v.actor_id AS voided_by,v.reason AS void_reason FROM client_refunds f JOIN insurance_requests r ON r.id=f.request_id LEFT JOIN client_refund_voids v ON v.refund_id=f.id ORDER BY f.created_at DESC,f.id DESC LIMIT 200 OFFSET ?"
        : "SELECT e.*,c.cancelled_at,c.actor_id AS cancelled_by FROM insurer_cash_entries e LEFT JOIN insurer_withdrawal_cancellations c ON c.entry_id=e.id " +
          "WHERE e.kind='" + (kind === "insurance-deposits" ? "deposit" : "withdrawal") + "' ORDER BY e.entry_date DESC,e.id DESC LIMIT 200 OFFSET ?";
      return { status: 200, body: { success: true, rows: (await db.prepare(query).bind(offset).all()).results } };
    }
    let body: Record<string, unknown> | null;
    let proof: { bytes: ArrayBuffer; mime: string; sha: string } | null = null;
    if (kind === "refunds" && request.method === "POST") {
      const contentType = request.headers.get("content-type") ?? "";
      if (!/^multipart\/form-data;\s*boundary=/i.test(contentType)) return fail(400, "invalid_body");
      const bytes = await readBytes(request, 4 * 1024 * 1024 + 8192);
      if (!bytes) return fail(400, "invalid_body");
      let form: FormData;
      try { form = await new Response(bytes, { headers: { "content-type": contentType } }).formData(); } catch { return fail(400, "invalid_body"); }
      body = Object.fromEntries([...form].filter(([, value]) => typeof value === "string"));
      const file = form.get("proof");
      if (file && typeof file !== "string" && file.size) {
        if (file.size > 4 * 1024 * 1024 || !["application/pdf", "image/jpeg", "image/png"].includes(file.type)) return fail(400, "invalid_proof");
        const bytes = await file.arrayBuffer();
        if (!matchesFile(bytes, file.type)) return fail(400, "invalid_proof");
        proof = { bytes, mime: file.type, sha: await sha256(bytes) };
      }
    } else body = await json(request);
    if (!body) return fail(400, "invalid_body");
    let action: string, op: string, payload: Record<string, unknown>;
    const statements: Statement[] = [];
    if (request.method === "PATCH") {
      if (kind === "refunds") {
        const refundId = body.id, reason = text(body.reason, 1000);
        if (!operation(refundId) || !reason) return fail(400, "invalid_body");
        action = "void_refund"; op = "void-refund:" + refundId; payload = { id: refundId, reason };
        statements.push(db.prepare("INSERT INTO client_refund_voids(refund_id,actor_id,reason) VALUES (?,?,?)").bind(refundId, user.id, reason));
      } else if (kind === "insurance-withdrawals") {
        if (!id(body.id) || !operation(body.operationId)) return fail(400, "invalid_body");
        action = "cancel_withdrawal"; op = body.operationId; payload = { id: body.id };
        statements.push(db.prepare("INSERT INTO insurer_withdrawal_cancellations(entry_id,operation_id,actor_id) VALUES (?,?,?)").bind(body.id, op, user.id));
      } else return fail(405, "method_not_allowed");
    } else if (request.method === "POST" && kind === "refunds") {
      const paymentId = body.paymentId, amount = minor(body.amount), reason = text(body.reason, 1000), reference = text(body.reference, 200);
      const method = text(body.method, 30);
      if (!operation(body.operationId) || !id(paymentId) || amount === null || !date(body.date) || !reason || !reference ||
          !["bank_transfer", "cash", "card", "other"].includes(method)) return fail(400, "invalid_body");
      action = "refund"; op = body.operationId;
      payload = { paymentId, amount, date: body.date, method, reason, reference, proof: proof?.sha ?? null };
      statements.push(db.prepare("INSERT INTO client_refunds(id,payment_id,request_id,amount_minor,refund_date,method,reason,reference,actor_id,proof_object_id) " +
        "VALUES (?,?,(SELECT request_id FROM payments WHERE id=?),?,?,?,?,?,?,?)"));
      // The proof reference is bound after its private object is staged.
      const prior = await db.prepare("SELECT actor,action,payload_json FROM accounting_operations WHERE id=?").bind(op)
        .first<{ actor: string; action: string; payload_json: string }>();
      if (prior) return prior.actor === user.id && prior.action === action && prior.payload_json === JSON.stringify(payload)
        ? { status: 200, body: { success: true, id: op } } : fail(409, "operation_conflict");
      let proofId: string | null = null;
      if (proof) {
        if (!env.DOCUMENTS?.put) return fail(503, "service_unavailable");
        proofId = crypto.randomUUID(); const key = "documents/v1/" + crypto.randomUUID();
        await db.prepare("INSERT INTO refund_proof_objects(id,actor_id,storage_key,sha256,mime_type,state,expires_at) VALUES (?,?,?,?,?,'staged',?)")
          .bind(proofId, user.id, key, proof.sha, proof.mime, Math.floor(Date.now()/1000)+1800).first();
        if (!await env.DOCUMENTS.put(key, proof.bytes, { onlyIf: new Headers({ "if-none-match": "*" }), sha256: proof.sha,
          httpMetadata: { contentType: "application/octet-stream", contentDisposition: "attachment", cacheControl: "private, no-store" } })) return fail(503, "upload_failed");
      }
      statements[0]=statements[0].bind(op, paymentId, paymentId, amount, body.date, method, reason, reference, user.id, proofId);
      if (proofId) statements.push(db.prepare("UPDATE refund_proof_objects SET state='adopted' WHERE id=? AND actor_id=? AND state='staged'").bind(proofId, user.id));
    } else if (request.method === "POST") {
      const company = body.insuranceCompanyId, amount = minor(body.amount);
      const entryDate = kind === "insurance-deposits" ? body.depositDate : body.withdrawalDate;
      const reason = text(body.reason, 1000), reference = text(body.reference, 200), method = text(body.paymentMethod, 80), note = text(body.note, 1000);
      if (!operation(body.operationId) || !id(company) || amount === null || !date(entryDate) ||
          (kind === "insurance-withdrawals" && !reason)) return fail(400, "invalid_body");
      action = kind === "insurance-deposits" ? "deposit" : "withdrawal"; op = body.operationId;
      payload = { company, amount, date: entryDate, reason: action === "deposit" ? note : reason, reference, method };
      statements.push(db.prepare("INSERT INTO insurer_cash_entries(id,operation_id,company_id,kind,amount_minor,entry_date,reason,reference,payment_method,actor_id) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(op, op, company, action, amount, entryDate, action === "deposit" ? note : reason, reference, method, user.id));
    } else return fail(405, "method_not_allowed");
    const encoded = JSON.stringify(payload);
    const previous = await db.prepare("SELECT actor,action,payload_json FROM accounting_operations WHERE id=?").bind(op)
      .first<{ actor: string; action: string; payload_json: string }>();
    if (previous) return previous.actor === user.id && previous.action === action && previous.payload_json === encoded
      ? { status: 200, body: { success: true, id: op } } : fail(409, "operation_conflict");
    const ledger = db.prepare("INSERT INTO accounting_operations(id,actor,action,payload_json,result_json) VALUES (?,?,?,?,?)")
      .bind(op, user.id, action, encoded, JSON.stringify({ success: true, id: op }));
    try { await db.batch([ledger, ...statements]); } catch { return fail(409, "accounting_conflict"); }
    return { status: 200, body: { success: true, id: op } };
  } catch { return fail(503, "service_unavailable"); }
}
