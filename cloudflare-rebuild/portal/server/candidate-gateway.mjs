import { processNotifications } from "./cloudflare-rebuild/worker/src/notifications.ts";
import api from "./cloudflare-rebuild/worker/src/index.ts";
import release, { authorizeRelease } from "./cloudflare-rebuild/worker/src/release.ts";
import { siteOrigin } from "./cloudflare-rebuild/worker/src/environment.ts";
import { secure } from "./gateway.ts";
import { portalApi } from "./contracts.mjs";

const aliases = new Map([
  ["/tracking", "/suivi"], ["/login", "/admin/connexion"], ["/admin", "/admin/dashboard"],
  ["/partner", "/partenaire/tableau-de-bord"], ["/partenaire", "/partenaire/tableau-de-bord"],
]);
const priorAssets = new Set(["/accounting-summary.js","/app.js","/hero.jpeg","/operations.js","/price-grids.css",
  "/price-grids.js","/pricing-directory.js","/pricing.js","/setup-status.js","/styles.css","/wordmark.png"]);
async function previousAsset(request,bindings,home) {
  const url=new URL(request.url);
  if(home)url.pathname="/previous-entry.html";
  const asset=secure(await bindings.ASSETS.fetch(new Request(url,{method:request.method})));
  asset.headers.set("cache-control","no-store");
  asset.headers.set("content-security-policy","default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if(home)asset.headers.delete("x-robots-tag");
  return asset;
}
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
      const phase=bindings.IF_PORTAL_PHASE;
      if(!["assets","routes","portal"].includes(phase))return secure(new Response(null,{status:503}));
      const read=request.method==="GET"||request.method==="HEAD";
      const home=path==="/"||path==="/index.html";
      if(read&&priorAssets.has(path))return previousAsset(request,bindings,false);
      if(read&&home&&phase!=="portal"&&request.headers.get("rsc")!=="1")
        return previousAsset(request,bindings,true);
      if(path==="/previous-entry.html")return secure(new Response(null,{status:404}));
      const internal = {
        DB:env.DB,
        API:{fetch:r=>api.fetch(r,env)},
        ASSETS:bindings.ASSETS,
        IF_PORTAL_ORIGIN:siteOrigin,
      };
      const hashed = path.startsWith("/_next/static/");
      if (read && (hashed || /^\/(?:brand\/)?if-sigorta-[\w.-]+\.(?:png|jpe?g|ico|svg|webp)$/.test(path) ||
          path === "/vendor/pdfjs/pdf.worker.min.mjs")) {
        const asset = secure(await bindings.ASSETS.fetch(request));
        if (hashed && asset.status === 200)
          asset.headers.set("cache-control","public, max-age=31536000, immutable");
        return asset;
      }
      // Distribute both generations of assets before exposing any new route.
      // The routes stage serves the complete application behind the old home.
      if(phase==="assets")return release.fetch(request,bindings);
      if (path.startsWith("/api/") || path === "/ready" || path === "/health") {
        const result=await portalApi(request,internal);
        // Only completed workflow mutations can wake the sender. Cron is the fallback.
        if(result.ok&&env.ENABLE_PREVIEW_DELIVERY==="true"&&["POST","PUT","PATCH"].includes(request.method)&&
          /\/(?:payment-receipt|receipt|payment|assign|whatsapp|policy|policies|status)$/.test(path))
          ctx.waitUntil(processNotifications(env).catch(()=>console.warn("Notification queue unavailable")));
        return secure(result,true);
      }
      if (!read) return secure(new Response(null,{status:405}));
      const redirected = alias(url);
      if (redirected) return secure(redirected);
      const page = secure(await next.fetch(request,internal,ctx));
      if ((path === "/" || path === "/robots.txt") && page.status === 200)
        page.headers.delete("x-robots-tag");
      return page;
    },
    scheduled:release.scheduled,
  };
}
