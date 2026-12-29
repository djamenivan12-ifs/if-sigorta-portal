import api from "./cloudflare-rebuild/worker/src/index.ts";
import release, { authorizeRelease } from "./cloudflare-rebuild/worker/src/release.ts";
import { siteOrigin } from "./cloudflare-rebuild/worker/src/environment.ts";
import { secure } from "./gateway.ts";
import { portalApi } from "./contracts.mjs";

const aliases = new Map([
  ["/tracking", "/suivi"], ["/login", "/admin/connexion"], ["/admin", "/admin/dashboard"],
  ["/partner", "/partenaire/tableau-de-bord"], ["/partenaire", "/partenaire/tableau-de-bord"],
]);
function alias(url) {
  const path = aliases.get(url.pathname.replace(/\/+$/,""));
  if (!path) return null;
  const dest = new URL(path,siteOrigin);
  const code = url.searchParams.get("code")?.trim().toUpperCase();
  if (path === "/suivi" && code && /^[A-Z0-9-]{1,64}$/.test(code)) dest.searchParams.set("code",code);
  return new Response(null,{status:302,headers:{location:dest.href}});
}

// Run the current API in the same Worker, using the existing release gate,
// secret, data and schedule. Never pass secrets or the bucket to Next.js.
export function candidate(next) {
  return {
    async fetch(request,bindings,ctx) {
      const env = await authorizeRelease(request,bindings);
      if (env instanceof Response) return env;
      const url = new URL(request.url);
      const path = url.pathname;
      const internal = {
        DB:env.DB,
        API:{fetch:r=>api.fetch(r,env)},
        ASSETS:bindings.ASSETS,
        IF_PORTAL_ORIGIN:siteOrigin,
      };
      if (path.startsWith("/api/") || path === "/ready" || path === "/health") {
        return secure(await portalApi(request,internal),true);
      }
      if (request.method !== "GET" && request.method !== "HEAD")
        return secure(new Response(null,{status:405}));
      const redirected = alias(url);
      if (redirected) return secure(redirected);
      const hashed = path.startsWith("/_next/static/");
      if (hashed || /^\/(?:brand\/)?if-sigorta-[\w.-]+\.(?:png|jpe?g|ico|svg|webp)$/.test(path) ||
          path === "/vendor/pdfjs/pdf.worker.min.mjs") {
        const asset = secure(await bindings.ASSETS.fetch(request));
        if (hashed && asset.status === 200)
          asset.headers.set("cache-control","public, max-age=31536000, immutable");
        return asset;
      }
      const page = secure(await next.fetch(request,internal,ctx));
      if ((path === "/" || path === "/robots.txt") && page.status === 200)
        page.headers.delete("x-robots-tag");
      return page;
    },
    scheduled:release.scheduled,
  };
}
