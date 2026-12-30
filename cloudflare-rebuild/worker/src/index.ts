import { canServe } from "./environment.ts";
import { handleAuth, verifyStaff } from "./auth.ts";
import { handleTracking } from "./tracking.ts";
import { handleRequests, type Bucket } from "./requests.ts";
import { cleanupDocuments } from "./document-cleanup.ts";
import { handleStaffRequests } from "./staff-requests.ts";
import { handlePayments } from "./payments.ts";
import { handleDownloads, type DownloadBucket } from "./downloads.ts";
import { handlePartner } from "./partner.ts";
import { handleWorkflow } from "./request-workflow.ts";
import { handlePolicies } from "./policies.ts";
import { handleAccounting } from "./accounting.ts";
import { handlePricingAdmin } from "./pricing-admin.ts";
import { handlePriceGrids } from "./price-grids.ts";
import { handleSettings } from "./settings.ts";
import { handleStaffAdmin } from "./staff-admin.ts";
import { handleNotes } from "./notes.ts";
import { handleReports } from "./reports.ts";
import { handleRenewals } from "./renewals.ts";
import { handleArchives, scheduledArchives } from "./archives.ts";
import { handleRecovery } from "./account-recovery.ts";
import { handleInsights } from "./insights.ts";
import { handleSetupStatus } from "./setup-status.ts";
import { handleIfAuto } from "./if-auto.ts";
import { handleNotifications, processNotifications, queuePaymentReminders, whatsappWebhook } from "./notifications.ts";
import type { DeliveryBindings } from "./environment.ts";
import { quoteAge } from "./quote.ts";

interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface D1DatabaseLike {
  prepare(query: string): D1StatementLike;
  batch(statements: D1StatementLike[]): Promise<unknown[]>;
}
interface R2BucketLike {
  list(options?: { limit?: number }): Promise<unknown>;
  put?: Bucket["put"];
  get?: DownloadBucket["get"];
  delete?(keys: string[]): Promise<void>;
}
export interface Env extends DeliveryBindings {
  APP_ENV: string;
  ALLOWED_ORIGINS: string;
  ENABLE_PREVIEW_ADMIN_READS?: string;
  ENABLE_PREVIEW_PUBLIC_QUOTE?: string;
  ENABLE_PREVIEW_AUTH?: string;
  ENABLE_PREVIEW_TRACKING?: string;
  ENABLE_PREVIEW_REQUESTS?: string;
  ENABLE_PREVIEW_STAFF?: string;
  ENABLE_PREVIEW_PAYMENTS?: string;
  ENABLE_PREVIEW_DOWNLOADS?: string;
  ENABLE_PREVIEW_ACCOUNTING?: string;
  ENABLE_PREVIEW_DELIVERY?: string;
  ENABLE_PREVIEW_REMINDERS?: string;
  PREVIEW_REMINDERS_SINCE?: string;
  AUTH_ORIGIN?: string;
  AUTH_RATE_LIMIT_KEY?: string;
  IF_AUTO_PREVIEW_STATUS_SECRET?: string;
  DB?: D1DatabaseLike;
  DOCUMENTS?: R2BucketLike;
}

const securityHeaders: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

function response(body: Record<string, unknown>, status = 200, origin?: string, allowed = false, extraHeaders?: Record<string, string>): Response {
  const headers = new Headers(securityHeaders);
  if (origin && allowed) {
    headers.set("access-control-allow-origin", origin);
    headers.set("vary", "Origin");
    headers.set("access-control-allow-credentials", "true");
    headers.set("access-control-allow-methods", "GET, OPTIONS");
    headers.set("access-control-allow-headers", "content-type,authorization,x-request-id,x-file-name");
  }
  for (const [key, value] of Object.entries(extraHeaders ?? {})) headers.set(key, value);
  return new Response(JSON.stringify(body), { status, headers });
}

function isOriginAllowed(origin: string | null, env: Env): boolean {
  if (!origin) return false;
  if (canServe(env) && env.ENABLE_PREVIEW_AUTH === "true" && origin === env.AUTH_ORIGIN) return true;
  return env.ALLOWED_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean).includes(origin);
}

function parsePositiveInteger(value: string | null, fallback: number): number | null {
  if (value === null) return fallback;
  if (!/^[0-9]+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseNonNegativeInteger(value: string | null, fallback: number): number | null {
  if (value === null) return fallback;
  if (!/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

async function readQuoteBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("invalid_body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > 2048) {
        await reader.cancel();
        throw new Error("body_too_large");
      }
      body += decoder.decode(result.value, { stream: true });
    }
    body += decoder.decode();
    return JSON.parse(body);
  } finally {
    reader.releaseLock();
  }
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    const allowed = isOriginAllowed(origin, env);

    // Reject explicitly supplied browser origins that are not allowlisted.
    // Requests without an Origin header remain valid for server-to-server
    // health checks and non-browser clients; they receive no CORS permission.
    if (origin && !allowed) {
      return response({ error: "origin_not_allowed" }, 403);
    }

    const quoteEnabled = url.pathname === "/api/insurance/price" &&
      canServe(env) && env.ENABLE_PREVIEW_PUBLIC_QUOTE === "true";
    const authMutation = canServe(env) && env.ENABLE_PREVIEW_AUTH === "true" &&
      ["/api/auth/login", "/api/auth/logout", "/api/auth/recover"].includes(url.pathname);
    const trackingMutation = canServe(env) && env.ENABLE_PREVIEW_TRACKING === "true" && url.pathname === "/api/tracking";
    const requestMutation = canServe(env) && env.ENABLE_PREVIEW_REQUESTS === "true" && ["/api/requests", "/api/requests/upload"].includes(url.pathname);
    const staffMutation = canServe(env) && env.ENABLE_PREVIEW_STAFF === "true" &&
      (/^\/api\/admin\/requests\/[^/]+\/(?:claim|assign)$/.test(url.pathname) ||
       (env.APP_ENV==="preview" && /^\/api\/admin\/if-auto\/reservations\/[a-f0-9]{32}\/release$/.test(url.pathname)) ||
       /^\/api\/admin\/(?:requests|clients)\/[^/]+\/notes(?:\/[^/]+)?$/.test(url.pathname) ||
       /^\/api\/admin\/renewals\/[^/]+\/(?:contact|interest)$/.test(url.pathname));
    const paymentMutation = canServe(env) && ((env.ENABLE_PREVIEW_DOWNLOADS === "true" && url.pathname === "/api/tracking/policy") ||
      env.ENABLE_PREVIEW_PAYMENTS === "true" &&
      (/^\/api\/(?:admin\/requests\/[^/]+\/status|partner\/requests\/[^/]+\/payment)$/.test(url.pathname) ||
       url.pathname === "/api/tracking/payment-receipt"));
    const policyMutation = canServe(env) && env.ENABLE_PREVIEW_STAFF === "true" &&
      /^\/api\/admin\/requests\/[^/]+\/policy$/.test(url.pathname);
    const partnerMutation = canServe(env) && env.ENABLE_PREVIEW_STAFF === "true" &&
      ["/api/partner/draft", "/api/partner/insurance/price", "/api/partner/requests", "/api/partner/requests/upload"].includes(url.pathname);
    const accountingMutation = canServe(env) && env.ENABLE_PREVIEW_ACCOUNTING === "true" &&
      (/^\/api\/admin\/accounting\/(?:insurance-deposits|insurance-withdrawals|refunds)$/.test(url.pathname) ||
       /^\/api\/admin\/pricing\/(?:insurance-companies|insurance-cost-rates|public-prices|partner-prices|partner-grids)$/.test(url.pathname) ||
       /^\/api\/admin\/settings\/(?:bank|contact)$/.test(url.pathname) ||
       /^\/api\/admin\/staff\/[^/]+\/recovery$/.test(url.pathname) || url.pathname === "/api/admin/staff");
    const notificationMutation = canServe(env) && env.ENABLE_PREVIEW_AUTH === "true" &&
      /^\/api\/admin\/notifications\/(?:process|retry)$/.test(url.pathname);
    const allowedMethods = partnerMutation ? ["GET", "POST", "PUT", "PATCH", "OPTIONS"] :
      staffMutation || paymentMutation || policyMutation || accountingMutation || notificationMutation ? ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] :
      quoteEnabled || authMutation || trackingMutation || requestMutation ? ["GET", "POST", "OPTIONS"] : ["GET", "OPTIONS"];

    if (request.method === "OPTIONS") {
      if (!allowed) return response({ error: "origin_not_allowed" }, 403);
      const requestedMethod = request.headers.get("access-control-request-method");
      if (requestedMethod && !allowedMethods.includes(requestedMethod.toUpperCase())) {
        return response(
          { error: "method_not_allowed" },
          405,
          origin ?? undefined,
          allowed,
          { allow: allowedMethods.join(", ") },
        );
      }
      const requestedHeaders = request.headers.get("access-control-request-headers");
      const allowedHeaders = new Set(["content-type", "authorization", "x-request-id", "x-file-name"]);
      if (requestedHeaders) {
        const hasDisallowedHeader = requestedHeaders
          .split(",")
          .map((header) => header.trim().toLowerCase())
          .some((header) => !header || !allowedHeaders.has(header));
        if (hasDisallowedHeader) {
          return response(
            { error: "headers_not_allowed" },
            403,
            origin ?? undefined,
            allowed,
          );
        }
      }
      const headers = new Headers(securityHeaders);
      headers.set("access-control-allow-origin", origin!);
      headers.set("access-control-allow-credentials", "true");
      headers.set("access-control-allow-methods", allowedMethods.join(", "));
      headers.set("access-control-allow-headers", "content-type,authorization,x-request-id,x-file-name");
      headers.set("access-control-max-age", "600");
      headers.set("vary", "Origin");
      return new Response(null, { status: 204, headers });
    }

    const webhookReply = await whatsappWebhook(request, env);
    if (webhookReply) return webhookReply;
    const autoReply = await handleIfAuto(request, env);
    if (autoReply) return response(autoReply.body, autoReply.status, origin ?? undefined, allowed);
    const archiveReply = await handleArchives(request, env);
    if (archiveReply) return archiveReply;
    const recoveryReply = await handleRecovery(request, env);
    if (recoveryReply) return response(recoveryReply.body, recoveryReply.status, origin ?? undefined, allowed);
    const setupReply = await handleSetupStatus(request, env);
    if (setupReply) return response(setupReply.body, setupReply.status, origin ?? undefined, allowed);
    const insightsReply = await handleInsights(request, env);
    if (insightsReply) return response(insightsReply.body, insightsReply.status, origin ?? undefined, allowed);
    const notificationReply = await handleNotifications(request, env);
    if (notificationReply) return response(notificationReply.body, notificationReply.status, origin ?? undefined, allowed);
    const downloadReply = await handleDownloads(request, env);
    if (downloadReply) return downloadReply;
    const accountingReply = await handleAccounting(request, env);
    if (accountingReply) return response(accountingReply.body, accountingReply.status, origin ?? undefined, allowed);
    const gridsReply = await handlePriceGrids(request, env);
    if (gridsReply) return response(gridsReply.body, gridsReply.status, origin ?? undefined, allowed);
    const pricingReply = await handlePricingAdmin(request, env);
    if (pricingReply) return response(pricingReply.body, pricingReply.status, origin ?? undefined, allowed);
    const settingsReply = await handleSettings(request, env);
    if (settingsReply) return response(settingsReply.body, settingsReply.status, origin ?? undefined, allowed);
    const staffAdminReply = await handleStaffAdmin(request, env);
    if (staffAdminReply) return response(staffAdminReply.body, staffAdminReply.status, origin ?? undefined, allowed);
    const notesReply = await handleNotes(request, env);
    if (notesReply) return response(notesReply.body, notesReply.status, origin ?? undefined, allowed);
    const reportReply = await handleReports(request, env);
    if (reportReply) return reportReply;
    const renewalReply = await handleRenewals(request, env);
    if (renewalReply) return response(renewalReply.body, renewalReply.status, origin ?? undefined, allowed);
    const policyReply = await handlePolicies(request, env);
    if (policyReply) return response(policyReply.body, policyReply.status, origin ?? undefined, allowed);
    const workflowReply = await handleWorkflow(request, env);
    if (workflowReply) return response(workflowReply.body, workflowReply.status, origin ?? undefined, allowed);
    const paymentReply = await handlePayments(request, env);
    if (paymentReply) return response(paymentReply.body, paymentReply.status, origin ?? undefined, allowed, paymentReply.headers);
    const partnerReply = await handlePartner(request, env);
    if (partnerReply) return response(partnerReply.body, partnerReply.status, origin ?? undefined, allowed);
    const requestReply = await handleRequests(request, env);
    if (requestReply) return response(requestReply.body, requestReply.status, origin ?? undefined, allowed, requestReply.headers);
    const staffReply = await handleStaffRequests(request, env);
    if (staffReply) return response(staffReply.body, staffReply.status, origin ?? undefined, allowed, staffReply.headers);
    const trackingReply = await handleTracking(request, env);
    if (trackingReply) return response(trackingReply.body, trackingReply.status, origin ?? undefined, allowed, trackingReply.headers);
    const authReply = await handleAuth(request, env);
    if (authReply) return response(authReply.body, authReply.status, origin ?? undefined, allowed, authReply.headers);

    // Resolve the partner from the verified session, never from a supplied ID.
    if (url.pathname === "/api/partner/me") {
      if (!canServe(env) || env.ENABLE_PREVIEW_AUTH !== "true") {
        return response({ error: "not_found" }, 404, origin ?? undefined, allowed);
      }
      if (request.method !== "GET") return response({ error: "method_not_allowed" }, 405, origin ?? undefined, allowed, { allow: "GET, OPTIONS" });
      if (!env.DB) return response({ error: "service_unavailable" }, 503, origin ?? undefined, allowed);
      try {
        const identity = await verifyStaff(request, env.DB, true);
        if (!identity) return response({ success: false, error: "unauthenticated" }, 401, origin ?? undefined, allowed);
        if (identity.role !== "partner") return response({ success: false, error: "forbidden" }, 403, origin ?? undefined, allowed);
        const partner = await env.DB.prepare(
          "SELECT id, code, company_name, manager_name, email, is_active FROM partners WHERE auth_user_id = ?"
        ).bind(identity.id).first<{ id: string; code: string; company_name: string; manager_name: string; email: string; is_active: number }>();
        if (!partner || partner.is_active !== 1) return response({ success: false, error: "forbidden" }, 403, origin ?? undefined, allowed);
        return response({ success: true, partner: { id: partner.id, code: partner.code, companyName: partner.company_name,
          managerName: partner.manager_name, email: partner.email, isActive: true } }, 200, origin ?? undefined, allowed);
      } catch {
        return response({ error: "service_unavailable" }, 503, origin ?? undefined, allowed);
      }
    }

    // Preview quote only: never use fixture prices to serve production.
    if (url.pathname === "/api/insurance/price") {
      if (!quoteEnabled) return response({ error: "not_found" }, 404, origin ?? undefined, allowed);
      if (request.method === "GET") {
        return response({ currency: "TRY", effectiveFrom: null, rows: [] }, 200, origin ?? undefined, allowed);
      }
      if (request.method !== "POST") {
        return response({ error: "method_not_allowed" }, 405, origin ?? undefined, allowed, { allow: allowedMethods.join(", ") });
      }
      let body: unknown;
      try {
        body = await readQuoteBody(request);
      } catch {
        return response({ error: "invalid_body" }, 400, origin ?? undefined, allowed);
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return response({ error: "invalid_body" }, 400, origin ?? undefined, allowed);
      }
      const { birthDate, duration } = body as Record<string, unknown>;
      if (typeof birthDate !== "string" || (duration !== 1 && duration !== 2)) {
        return response({ error: "invalid_quote" }, 400, origin ?? undefined, allowed);
      }
      const age = quoteAge(birthDate.trim());
      if (age === null) return response({ error: "invalid_birth_date" }, 400, origin ?? undefined, allowed);
      if (!env.DB) return response({ error: "service_unavailable" }, 503, origin ?? undefined, allowed);
      try {
        const result = await env.DB.prepare(
          "SELECT one_year_price_minor, two_year_price_minor FROM insurance_price_ranges " +
          "WHERE is_active = 1 AND minimum_age <= ? AND maximum_age >= ? ORDER BY minimum_age LIMIT 2"
        ).bind(age, age).all<{ one_year_price_minor: number; two_year_price_minor: number }>();
        if (result.results.length > 1) throw new Error("ambiguous_grid");
        const row = result.results[0];
        const minor = row ? (duration === 1 ? row.one_year_price_minor : row.two_year_price_minor) : null;
        if (minor !== null && (!Number.isSafeInteger(minor) || minor <= 0)) throw new Error("invalid_price");
        return response({ age, duration, price: minor === null ? null : minor / 100, available: minor !== null }, 200, origin ?? undefined, allowed);
      } catch {
        return response({ error: "service_unavailable" }, 503, origin ?? undefined, allowed);
      }
    }

    // The first protected read is deliberately disabled unless this isolated
    // preview explicitly enables it. No authentication issuance or writes exist.
    if (url.pathname === "/api/admin/accounting/insurance-companies") {
      if (!canServe(env) || env.ENABLE_PREVIEW_ADMIN_READS !== "true") {
        return response({ error: "not_found" }, 404, origin ?? undefined, allowed);
      }
      if (request.method !== "GET") {
        return response({ error: "method_not_allowed" }, 405, origin ?? undefined, allowed, { allow: "GET, OPTIONS" });
      }
      if (!env.DB) return response({ error: "service_unavailable" }, 503, origin ?? undefined, allowed);
      try {
        const identity = await verifyStaff(request, env.DB, canServe(env) && env.ENABLE_PREVIEW_AUTH === "true");
        if (!identity) return response({ error: "unauthenticated" }, 401, origin ?? undefined, allowed);
        if (identity.role !== "admin") return response({ error: "forbidden" }, 403, origin ?? undefined, allowed);

        const limit = parsePositiveInteger(url.searchParams.get("limit"), 100);
        const afterId = url.searchParams.get("afterId") ?? "";
        if (limit === null || limit > 500 || afterId.length > 128 ||
            (url.searchParams.has("afterId") && !afterId.trim())) {
          return response({ error: "invalid_pagination" }, 400, origin ?? undefined, allowed);
        }
        const result = await env.DB.prepare(
          "SELECT id, name, is_active, updated_at FROM insurance_companies WHERE id > ? ORDER BY id LIMIT ?"
        ).bind(afterId, limit + 1).all<{ id: string; name: string; is_active: number; updated_at: string }>();
        const hasMore = result.results.length > limit;
        const companies = result.results.slice(0, limit).map((row) => ({
          id: row.id, name: row.name, is_active: row.is_active === 1, updated_at: row.updated_at,
        }));
        return response({
          success: true, companies,
          pagination: { limit, hasMore, nextCursor: hasMore ? companies[companies.length - 1].id : null },
        }, 200, origin ?? undefined, allowed);
      } catch {
        return response({ error: "service_unavailable" }, 503, origin ?? undefined, allowed);
      }
    }

    if (url.pathname === "/api/catalog/provinces" ||
        /^\/api\/catalog\/provinces\/\d+\/districts$/.test(url.pathname) ||
        /^\/api\/catalog\/districts\/\d+\/neighborhoods$/.test(url.pathname)) {
      if (request.method !== "GET") {
        return response({ error: "method_not_allowed" }, 405, origin ?? undefined, allowed, { allow: "GET, OPTIONS" });
      }
      if (!env.DB) return response({ error: "service_unavailable" }, 503, origin ?? undefined, allowed);

      try {
        if (url.pathname === "/api/catalog/provinces") {
          const result = await env.DB.prepare(
            "SELECT id, name FROM provinces ORDER BY name COLLATE NOCASE, id"
          ).all<{ id: number; name: string }>();
          return response({ data: result.results }, 200, origin ?? undefined, allowed);
        }

        const districtMatch = url.pathname.match(/^\/api\/catalog\/provinces\/(\d+)\/districts$/);
        if (districtMatch) {
          const provinceId = Number(districtMatch[1]);
          if (!Number.isSafeInteger(provinceId) || provinceId < 1) {
            return response({ error: "invalid_id" }, 400, origin ?? undefined, allowed);
          }
          const result = await env.DB.prepare(
            "SELECT id, province_id, name FROM districts WHERE province_id = ? ORDER BY name COLLATE NOCASE, id"
          ).bind(provinceId).all<{ id: number; province_id: number; name: string }>();
          return response({ data: result.results }, 200, origin ?? undefined, allowed);
        }

        const neighborhoodMatch = url.pathname.match(/^\/api\/catalog\/districts\/(\d+)\/neighborhoods$/);
        if (neighborhoodMatch) {
          const districtId = Number(neighborhoodMatch[1]);
          if (!Number.isSafeInteger(districtId) || districtId < 1) {
            return response({ error: "invalid_id" }, 400, origin ?? undefined, allowed);
          }

          // A district can contain thousands of neighborhoods. Keyset pagination
          // bounds each response and avoids offset scans on the large catalog table.
          const limit = parsePositiveInteger(url.searchParams.get("limit"), 200);
          const afterId = parseNonNegativeInteger(url.searchParams.get("afterId"), 0);
          if (limit === null || limit > 500 || afterId === null || afterId < 0) {
            return response({ error: "invalid_pagination" }, 400, origin ?? undefined, allowed);
          }
          const result = await env.DB.prepare(
            "SELECT id, district_id, name FROM neighborhoods_catalog WHERE district_id = ? AND id > ? ORDER BY id LIMIT ?"
          ).bind(districtId, afterId, limit + 1).all<{ id: number; district_id: number; name: string }>();
          const hasMore = result.results.length > limit;
          const data = hasMore ? result.results.slice(0, limit) : result.results;
          const nextCursor = hasMore && data.length ? data[data.length - 1].id : null;
          return response({ data, pagination: { limit, nextCursor, hasMore } }, 200, origin ?? undefined, allowed);
        }
      } catch {
        return response({ error: "catalog_unavailable" }, 503, origin ?? undefined, allowed);
      }
    }

    if (url.pathname === "/health" || url.pathname === "/ready") {
      if (request.method !== "GET") {
        return response({ error: "method_not_allowed" }, 405, origin ?? undefined, allowed, { allow: "GET, OPTIONS" });
      }
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return response({
        ok: true,
        service: "if-sigorta-api",
        environment: env.APP_ENV || "unknown",
        timestamp: new Date().toISOString(),
      }, 200, origin ?? undefined, allowed);
    }

    if (url.pathname === "/ready" && request.method === "GET") {
      const checks = { d1Reachable: false, schemaReady: false, r2Reachable: false };
      if (env.DB) {
        try {
          const result = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
          checks.d1Reachable = result?.ok === 1;
          if (checks.d1Reachable) {
            const requiredMigrations = [
              "0001_control_plane",
              "0002_address_catalog",
              "0003_insurer_cost_rate_foundation",
              "0004_rate_change_history_trigger",
              "0005_rate_history_actor_context",
              "0006_accounting_operation_idempotency",
              "0007_immutable_rate_history",
              "0008_immutable_accounting_ledger",
              "0009_auth_session_foundation",
              "0010_public_price_ranges",
              "0011_preview_auth_credentials",
              "0012_partner_identity",
              "0013_request_tracking_foundation",
              "0014_direct_request_documents",
              "0015_document_cleanup_queue",
              "0016_payment_receipt_workflow",
              "0017_partner_requests_and_drafts",
              "0018_policy_workflow",
              "0019_accounting_workflows",
                "0020_service_settings",
                "0021_staff_profiles",
                "0022_internal_notes",
                "0023_renewals_notifications",
              "0024_archive_snapshots",
              "0025_account_recovery",
              "0026_atomic_assignments",
              "0027_insight_indexes",
              "0028_district_catalog",
              "0029_portal_history",
              "0030_access_delivery",
            ];
            const migrationRows = await env.DB.prepare(
              "SELECT id FROM schema_migrations WHERE id IN (" + requiredMigrations.map(() => "?").join(", ") + ")"
            ).bind(...requiredMigrations).all<{ id: string }>();
            const applied = new Set(migrationRows.results.map((row) => row.id));
            checks.schemaReady = requiredMigrations.every((id) => applied.has(id));
          }
        } catch {
          // A reachable database without the required migration ledger is not ready.
          checks.schemaReady = false;
        }
      }
      if (env.DOCUMENTS) {
        try {
          await env.DOCUMENTS.list({ limit: 1 });
          checks.r2Reachable = true;
        } catch {
          checks.r2Reachable = false;
        }
      }
      const ready = checks.d1Reachable && checks.schemaReady && checks.r2Reachable;
      return response({ ok: ready, service: "if-sigorta-api", checks }, ready ? 200 : 503, origin ?? undefined, allowed);
    }

    return response({ error: "not_found" }, 404, origin ?? undefined, allowed);
  },
  async scheduled(controller: { scheduledTime: number }, env: Env): Promise<void> {
    if (!canServe(env) || !env.DB || !env.DOCUMENTS?.delete) return;
    await cleanupDocuments(env.DB, { delete: keys => env.DOCUMENTS!.delete!(keys) }, Math.floor(controller.scheduledTime / 1000));
    await scheduledArchives(env, controller.scheduledTime);
    if (env.ENABLE_PREVIEW_DELIVERY === "true") {
      await queuePaymentReminders(env, controller.scheduledTime);
      await processNotifications(env);
    }
  },
};

export default worker;
