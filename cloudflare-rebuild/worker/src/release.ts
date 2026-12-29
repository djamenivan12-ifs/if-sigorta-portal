import worker from "./index.ts";
import { openSite, siteOrigin, type ReleaseBindings } from "./environment.ts";

function trackingReference(url: URL) {
  const code = url.searchParams.get("code")?.trim().toUpperCase();
  return code && /^[A-Z0-9-]{1,64}$/.test(code) ? code : null;
}

function closed(status = 503) {
  return new Response(status === 503 ? "Service temporairement indisponible." : "Accès refusé.", {
    status, headers: { "cache-control":"no-store", "content-type":"text/plain; charset=utf-8",
      "x-content-type-options":"nosniff", "x-robots-tag":"noindex", "referrer-policy":"no-referrer",
      ...(status === 503 ? {"retry-after":"300"} : {}) }
  });
}

// Both the current release and the original Next.js portal use this gate.
export async function authorizeRelease(request: Request, bindings: ReleaseBindings) {
    const url = new URL(request.url);
    // Old HTTP bookmarks can navigate to the canonical site. Do not replay
    // insecure form bodies, API calls, or untrusted query parameters.
    if (url.origin === siteOrigin.replace(/^https:/, "http:")) {
      if (!["GET","HEAD"].includes(request.method) || /^\/api(?:\/|$)/.test(url.pathname)) return closed(403);
      const destination = new URL(siteOrigin);
      if (/^\/[a-z0-9_./-]*$/i.test(url.pathname) && !url.pathname.startsWith("//")) {
        destination.pathname = url.pathname;
      }
      const code = trackingReference(url);
      if (code && /^\/(?:(?:suivi|tracking|demande\/confirmation)\/?)?$/.test(url.pathname)) {
        destination.searchParams.set("code", code);
      }
      return new Response(null, {status: 308, headers: {
        location: destination.href, "cache-control": "no-store", "referrer-policy": "no-referrer"
      }});
    }
    if (url.origin !== siteOrigin) return closed(404);
    const origin = request.headers.get("origin");
    const webhook = request.method === "POST" && url.pathname === "/api/webhooks/whatsapp" && origin === null;
    if (!webhook && ((origin && origin !== siteOrigin) ||
        (!["GET","HEAD","OPTIONS"].includes(request.method) && origin !== siteOrigin))) return closed(403);
    const env = await openSite(bindings);
    if (!env) return closed();
    return env;
}

export default {
  async fetch(request: Request, bindings: ReleaseBindings): Promise<Response> {
    const env = await authorizeRelease(request, bindings);
    if (env instanceof Response) return env;
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || ["/ready","/health"].includes(url.pathname)) {
      return worker.fetch(request, env);
    }
    if (!["GET","HEAD"].includes(request.method)) return closed(405);
    const aliases: Record<string,string> = {
      "/suivi":"tracking", "/tracking":"tracking", "/demande":"request",
      "/login":"staff", "/admin":"staff", "/partner":"staff", "/partenaire":"staff"
    };
    const path = url.pathname.replace(/\/+$/, "");
    const section = /^\/demande\/etape-[1-5]$/.test(path) ? "request" :
      path === "/demande/confirmation" ? "tracking" :
      /^\/(?:admin|partenaire)\/[a-z0-9/-]+$/i.test(path) ? "staff" :
      Object.hasOwn(aliases,path) ? aliases[path] : null;
    if (section) {
      const target = new URL(siteOrigin);
      const code = trackingReference(url);
      if (section === "tracking" && code) target.searchParams.set("code",code);
      target.hash = section;
      return new Response(null, {status:302,headers:{location:target.href,"cache-control":"no-store","referrer-policy":"no-referrer"}});
    }
    if (!bindings.ASSETS) return closed();
    return bindings.ASSETS.fetch(request);
  },
  async scheduled(controller: { scheduledTime:number }, bindings: ReleaseBindings) {
    const env = await openSite(bindings);
    if (env) await worker.scheduled(controller, env);
  },
};
