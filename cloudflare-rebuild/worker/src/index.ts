export interface Env {
  APP_ENV: string;
  ALLOWED_ORIGINS: string;
  // The readiness endpoint only verifies that bindings exist; business routes will
  // add the concrete Cloudflare binding types when they are implemented.
  DB?: unknown;
  DOCUMENTS?: unknown;
}

const securityHeaders: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

function response(body: Record<string, unknown>, status = 200, origin?: string, allowed = false): Response {
  const headers = new Headers(securityHeaders);
  if (origin && allowed) {
    headers.set("access-control-allow-origin", origin);
    headers.set("vary", "Origin");
    headers.set("access-control-allow-credentials", "true");
    headers.set("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    headers.set("access-control-allow-headers", "content-type,authorization,x-request-id");
  }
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

    if (request.method === "OPTIONS") {
      if (!allowed) return response({ error: "origin_not_allowed" }, 403);
      const headers = new Headers(securityHeaders);
      headers.set("access-control-allow-origin", origin!);
      headers.set("access-control-allow-credentials", "true");
      headers.set("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      headers.set("access-control-allow-headers", "content-type,authorization,x-request-id");
      headers.set("access-control-max-age", "600");
      headers.set("vary", "Origin");
      return new Response(null, { status: 204, headers });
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
      const checks = {
        d1Configured: Boolean(env.DB),
        r2Configured: Boolean(env.DOCUMENTS),
      };
      const ready = checks.d1Configured && checks.r2Configured;
      return response({ ok: ready, service: "if-sigorta-api", checks }, ready ? 200 : 503, origin ?? undefined, allowed);
    }

    return response({ error: "not_found" }, 404, origin ?? undefined, allowed);
  },
};

export default worker;
