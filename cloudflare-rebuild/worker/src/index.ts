interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface D1DatabaseLike {
  prepare(query: string): D1StatementLike;
}
interface R2BucketLike {
  list(options?: { limit?: number }): Promise<unknown>;
}
export interface Env {
  APP_ENV: string;
  ALLOWED_ORIGINS: string;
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
    headers.set("access-control-allow-headers", "content-type,authorization,x-request-id");
  }
  for (const [key, value] of Object.entries(extraHeaders ?? {})) headers.set(key, value);
  return new Response(JSON.stringify(body), { status, headers });
}

function isOriginAllowed(origin: string | null, env: Env): boolean {
  if (!origin) return false;
  return env.ALLOWED_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean).includes(origin);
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

    if (request.method === "OPTIONS") {
      if (!allowed) return response({ error: "origin_not_allowed" }, 403);
      const requestedMethod = request.headers.get("access-control-request-method");
      if (requestedMethod && !["GET", "OPTIONS"].includes(requestedMethod.toUpperCase())) {
        return response(
          { error: "method_not_allowed" },
          405,
          origin ?? undefined,
          allowed,
          { allow: "GET, OPTIONS" },
        );
      }
      const requestedHeaders = request.headers.get("access-control-request-headers");
      const allowedHeaders = new Set(["content-type", "authorization", "x-request-id"]);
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
      headers.set("access-control-allow-methods", "GET, OPTIONS");
      headers.set("access-control-allow-headers", "content-type,authorization,x-request-id");
      headers.set("access-control-max-age", "600");
      headers.set("vary", "Origin");
      return new Response(null, { status: 204, headers });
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
          const result = await env.DB.prepare(
            "SELECT id, district_id, name FROM neighborhoods WHERE district_id = ? ORDER BY name COLLATE NOCASE, id"
          ).bind(districtId).all<{ id: number; district_id: number; name: string }>();
          return response({ data: result.results }, 200, origin ?? undefined, allowed);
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
      const checks = { d1Reachable: false, r2Reachable: false };
      if (env.DB) {
        try {
          const result = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
          checks.d1Reachable = result?.ok === 1;
        } catch {
          checks.d1Reachable = false;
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
      const ready = checks.d1Reachable && checks.r2Reachable;
      return response({ ok: ready, service: "if-sigorta-api", checks }, ready ? 200 : 503, origin ?? undefined, allowed);
    }

    return response({ error: "not_found" }, 404, origin ?? undefined, allowed);
  },
};

export default worker;
