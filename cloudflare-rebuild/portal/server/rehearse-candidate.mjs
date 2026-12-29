import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, join, sep } from "node:path";

const foreign = /if-sigorta-(?:next|api|original)-preview|6f1cbda0-ccb3-48b0-907d-12f7a7caf63b|supabase\.(?:co|com)|@supabase\//i;
const site = "https://ifsigorta.com";

// Load the actual Wrangler dry-run bundle with fresh, disposable bindings.
// Never pass account IDs, D1 IDs, or production credentials to Miniflare.
export function runtime(dir) {
  assert.ok(existsSync(join(dir,".if-portal-candidate")));
  assert.ok(!existsSync(join(dir,".if-portal-server")));
  const source=readFileSync(join(dir,"wrangler.jsonc"),"utf8");
  assert.doesNotMatch(source,foreign);
  const profile=JSON.parse(source);
  assert.equal(profile.name,"if-sigorta-api");
  assert.equal(profile.vars.IF_PORTAL_ORIGIN,site);
  assert.equal(profile.workers_dev,false);
  assert.equal(profile.preview_urls,false);
  assert.equal(profile.assets.run_worker_first,true);
  assert.deepEqual(profile.d1_databases.map(d=>d.binding),["RELEASE_DB"]);
  assert.deepEqual(profile.r2_buckets.map(b=>b.binding),["RELEASE_DOCUMENTS"]);
  assert.equal(profile.services,undefined);
  const script=readFileSync(join(dir,".candidate-worker","worker.js"),"utf8");
  assert.doesNotMatch(script,foreign,"Unexpected external service in candidate");
  const root=resolve(dir,profile.assets.directory);
  const files=async request=>{
    const path=resolve(root,"."+new URL(request.url).pathname);
    if(!path.startsWith(root+sep)||!existsSync(path))return new Response(null,{status:404});
    return new Response(readFileSync(path),{headers:{"content-type":path.endsWith(".png")?"image/png":"application/octet-stream"}});
  };
  return {modules:true,script,compatibilityFlags:profile.compatibility_flags,serviceBindings:{ASSETS:files}};
}

export async function checkPages({call,requestCode,request}) {
  const page=async(path,staff=false)=>{
    const response=await call(path,{staff});
    assert.match(response.headers.get("cache-control"),/no-store/);
    assert.equal(response.headers.get("x-frame-options"),"DENY");
    assert.equal(response.headers.get("referrer-policy"),"no-referrer");
    assert.match(response.headers.get("content-type"),/text\/html/);
    const html=await response.text();
    assert.ok(/<html[ >]/.test(html),path);
    assert.ok(!foreign.test(html),path);
    assert.ok(!/NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK|data-dgst="[^"]+"|Application error:/.test(html),path);
    return html;
  };
  const home=await page("/");
  assert.ok(home.includes("/demande/etape-1") && home.includes("if-sigorta-hero.jpeg"));
  const css=home.match(/href="(\/_next\/static\/[^"?]+\.css)/)?.[1];
  assert.ok(css);
  const style=await call(css);
  assert.match(style.headers.get("cache-control"),/immutable/);
  assert.ok((await style.text()).length>1000);
  const logo=await call("/if-sigorta-logo.png");
  assert.equal(logo.headers.get("content-type"),"image/png");
  assert.equal(new Uint8Array(await logo.arrayBuffer())[0],137);
  await call("/icon.png");
  assert.match(await (await call("/robots.txt")).text(),/Disallow: \/admin\//);
  await page("/demande/etape-1");
  await page("/suivi");
  await page("/admin/connexion");
  await page("/partenaire/connexion");
  const jump=await call("/tracking?code=if-demo&phone=000",{status:302});
  assert.equal(jump.headers.get("location"),site+"/suivi?code=IF-DEMO");
  const loggedOut=await call("/admin/dashboard",{status:307});
  assert.equal(new URL(loggedOut.headers.get("location"),site).pathname,"/admin/connexion");
  await page("/admin/dashboard",true);
  assert.ok((await page("/admin/dossiers",true)).includes(requestCode));
  assert.ok((await page(request.replace("/api/admin/requests/","/admin/dossiers/"),true)).includes(requestCode));
  console.log("Original compiled portal, static assets, public routes, role redirects and authenticated D1 views passed.");
}
