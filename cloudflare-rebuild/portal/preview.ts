// A separate workers.dev hostname. Only the test API is bound here.
interface Service { fetch(request: Request): Promise<Response> }
interface Env { API: Service }
const backend = "https://if-sigorta-api-preview.djamenivan12.workers.dev";
const policy = [
  "default-src 'self'", "style-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "connect-src 'self'", "frame-src 'none'", "frame-ancestors 'none'",
  "form-action 'self'", "base-uri 'self'", "object-src 'none'", "media-src 'self' blob:", "worker-src 'self' blob:",
].join("; ");

export function secure(response: Response, isAPI = false) {
  const result = new Response(response.body, response);
  const headers = result.headers;
  headers.delete("access-control-allow-origin");
  headers.delete("access-control-allow-credentials");
  headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (!isAPI) headers.set("Content-Security-Policy", policy);
  if (isAPI || !headers.get("content-type")?.startsWith("image/")) {
    headers.set("Cache-Control", "private, no-store");
  }
  return result;
}

export async function serve(request: Request, env: Env, expectedOrigin: string, render: () => Promise<Response>) {
    const url = new URL(request.url);
    if (url.origin !== expectedOrigin) return secure(new Response(null, { status: 404 }));
    const read = request.method === "HEAD" || request.method === "GET";
    if (url.pathname.startsWith("/api/") || ["/health", "/ready"].includes(url.pathname)) {
      const origin = request.headers.get("origin");
      if ((origin !== null || !read) && origin !== expectedOrigin) return secure(new Response(null, { status: 403 }));
      const dest = new URL(backend);
      dest.pathname = url.pathname;
      dest.search = url.search;
      const forwarded = new Request(dest, request);
      if (origin) forwarded.headers.set("origin", backend);
      forwarded.headers.delete("referer");
      return secure(await env.API.fetch(forwarded), true);
    }
    if (!read) return secure(new Response(null, { status: 405 }));
    return secure(await render());
}
