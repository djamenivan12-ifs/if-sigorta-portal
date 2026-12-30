import { timingSafeEqual } from "node:crypto";
import { verifyStaff } from "./auth.ts";
import { canServe } from "./environment.ts";
import type { Env } from "./index.ts";

const adminPath = "/api/admin/if-auto/status";
const listPath = "/api/admin/if-auto/reservations";
const probePath = "/api/if-auto/worker/status";
const fail = (status: number, error: string) => ({status, body: {error}});
const unavailable = () => fail(503, "unavailable");
const flags = {canClaim: false, canPurchase: false, canUpload: false} as const;

// A Worker service binding can represent an empty POST as a zero-length
// stream. Read at most one chunk and reject data even if its length was hidden.
async function emptyHandover(request: Request) {
  const size=request.headers.get("content-length");
  if (size!==null && size!=="0") return false;
  if (!request.body) return true;
  try {
    const reader=request.body.getReader();
    const {done}=await reader.read();
    if (!done) void reader.cancel().catch(()=>{});
    return done;
  } catch {return false;}
}

// Read the gates, queue and exclusions from one D1 snapshot. Do not return
// request references, names, prices, or the contents of the observation log.
const overview = `
  SELECT s.enabled,s.worker_ready,s.revision,
    count(i.source) confirmed,
    count(CASE WHEN i.queued=1 THEN 1 END) queued,
    count(CASE WHEN i.reason='reserved' THEN 1 END) reserved,
    count(CASE WHEN (i.queued=1 OR i.reason='reserved') AND i.source='direct' THEN 1 END) direct,
    count(CASE WHEN (i.queued=1 OR i.reason='reserved') AND i.source='partner' THEN 1 END) partner,
    count(CASE WHEN i.reason='handover' THEN 1 END) handover,
    EXISTS(SELECT 1 FROM if_auto_preview_control c WHERE c.revision=s.revision
      AND s.worker_ready=1 AND s.enabled=1) automatic,
    count(CASE WHEN i.reason='clear' AND i.queued=0 THEN 1 END) outside_window,
    count(CASE WHEN i.reason='assigned' THEN 1 END) assigned,
    count(CASE WHEN i.reason='policy' THEN 1 END) policy,
    count(CASE WHEN i.reason='payment' THEN 1 END) payment,
    count(CASE WHEN i.reason='refund' THEN 1 END) refund,
    count(CASE WHEN i.reason='partner_inactive' THEN 1 END) partner_inactive
  FROM if_auto_settings s LEFT JOIN if_auto_dispatch i ON 1=1
  WHERE s.singleton=1 AND EXISTS (
    SELECT 1 FROM schema_migrations WHERE id='0031_if_auto_observation'
  ) AND EXISTS(SELECT 1 FROM schema_migrations WHERE id='0032_if_auto_reservations') GROUP BY s.singleton`;

type Row = Record<"enabled" | "worker_ready" | "revision" | "confirmed" | "direct" | "partner" | "automatic" | "reserved" | "queued" | "handover" |
  "outside_window" | "assigned" | "policy" | "payment" | "refund" | "partner_inactive", number>;

export async function handleIfAuto(request: Request, env: Env) {
  const url = new URL(request.url);
  const probe = url.pathname === probePath;
  const list = url.pathname === listPath;
  const release = url.pathname.match(/^\/api\/admin\/if-auto\/reservations\/([a-f0-9]{32})\/release$/);
  if (!probe && !list && !release && url.pathname !== adminPath) return null;
  const hidden = () => fail(404, "not_found");
  if (!canServe(env) || url.search || url.hash) return hidden();
  if (probe) {
    // A dedicated, preview-only credential. Never fall back to a browser
    // session, notification key, signing key or the production rate limit key.
    const secret = env.IF_AUTO_PREVIEW_STATUS_SECRET;
    if (env.APP_ENV !== "preview" || request.headers.has("origin") || request.headers.has("cookie") ||
        !secret || !/^[a-f0-9]{64}$/.test(secret) || secret === env.AUTH_RATE_LIMIT_KEY) return hidden();
    const actual = Buffer.from(request.headers.get("authorization") ?? "");
    const expected = Buffer.from("Bearer " + secret);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return fail(401, "unauthorized");
  } else if (env.ENABLE_PREVIEW_AUTH !== "true" || env.ENABLE_PREVIEW_STAFF !== "true") return hidden();
  if ((list || release) && env.APP_ENV!=="preview") return hidden();
  if (request.method !== (release?"POST":"GET")) return fail(405, "method_not_allowed");
  if (release && (!env.AUTH_ORIGIN || request.headers.get("origin")!==env.AUTH_ORIGIN ||
      request.headers.get("x-request-id")!==release[1])) return fail(403,"confirmation_required");
  if (!env.DB) return unavailable();
  try {
    if (!probe) {
      const staff = await verifyStaff(request, env.DB, true);
      if (!staff) return fail(401, "unauthenticated");
      if (staff.role !== "admin") return fail(403, "forbidden");
      if (release) {
        if (!await emptyHandover(request)) return fail(403,"confirmation_required");
        const row=await env.DB.prepare(
          "UPDATE if_auto_reservations SET released_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),released_by=? "+
          "WHERE id=? AND released_at IS NULL AND EXISTS(SELECT 1 FROM auth_identities WHERE id=? AND role='admin' AND is_active=1) RETURNING id"
        ).bind(staff.id,release[1],staff.id).first();
        if (!row) {
          const prior=await env.DB.prepare("SELECT 1 FROM if_auto_reservations WHERE id=? AND released_by=? AND released_at IS NOT NULL")
            .bind(release[1],staff.id).first();
          if(!prior)return fail(409,"reservation_changed");
        }
        return {status:200,body:{success:true,manual:true,canPurchase:false}};
      }
      if (list) {
        const holds=await env.DB.prepare(
          "SELECT h.id,r.request_code code,r.source,h.reserved_at since FROM if_auto_reservations h "+
          "JOIN insurance_requests r ON r.id=h.request_id WHERE h.released_at IS NULL ORDER BY h.reserved_at,h.id LIMIT 51"
        ).all<{id:string;code:string;source:string;since:string}>();
        return {status:200,body:{reservations:holds.results.slice(0,50),more:holds.results.length>50}};
      }
    }
    const row = await env.DB.prepare(overview).first<Row>();
    if (!row || ![0,1].includes(row.enabled) || ![0,1].includes(row.worker_ready) ||
        !Object.values(row).every(n => Number.isSafeInteger(n) && n >= 0)) return unavailable();
    const queuedJobCount = row.queued;
    const manual = {
      assigned: row.assigned, policy: row.policy, payment: row.payment, refund: row.refund,
      inactivePartner: row.partner_inactive, outsideWindow: row.outside_window,
    };
    if (row.direct + row.partner !== queuedJobCount+row.reserved ||
        row.confirmed !== queuedJobCount + row.reserved + row.handover + Object.values(manual).reduce((sum,n) => sum+n, 0) ||
        (queuedJobCount && !(row.enabled && row.worker_ready))) return unavailable();
    const state = {enabled: !!row.enabled, workerReady: !!row.worker_ready,
      revision: row.revision, queuedJobCount, ...flags};
    if (probe) return {status:200, body:{
      protocol:"if-auto-preview-v1", mode:"staging_status_only", stagingDatabaseConnected:true, ...state
    }};
    const skyline=await env.DB.prepare("SELECT outcome,checked_at checkedAt FROM if_auto_skyline_checks ORDER BY checked_at DESC,id DESC LIMIT 1")
      .first<{outcome:string;checkedAt:string}>();
    return {status:200, body:{
      ...state, confirmed:row.confirmed, direct:row.direct, partner:row.partner, manual,
      reserved:row.reserved, handovers:row.handover, automatic:!!row.automatic, skyline,
      observedAt:new Date().toISOString(),
    }};
  } catch { return unavailable(); }
}
