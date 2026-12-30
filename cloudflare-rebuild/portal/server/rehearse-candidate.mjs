import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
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
  assert.equal(profile.vars.IF_PORTAL_PHASE,"portal");
  for(const phase of ["assets","routes"]){
    const step=JSON.parse(readFileSync(join(dir,"wrangler."+phase+".jsonc"),"utf8"));
    assert.deepEqual(step,{...profile,vars:{...profile.vars,IF_PORTAL_PHASE:phase}});
  }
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
    if(!path.startsWith(root+sep)||!existsSync(path)||path===root+sep)return new Response(null,{status:404});
    const type=path.endsWith(".png")?"image/png":path.endsWith(".html")?"text/html":
      path.endsWith(".js")?"text/javascript":"application/octet-stream";
    return new Response(readFileSync(path),{headers:{"content-type":type}});
  };
  return {modules:true,script,compatibilityFlags:profile.compatibility_flags,serviceBindings:{ASSETS:files}};
}

export async function checkTransition({dir,Miniflare,convert,options}) {
  const root=join(dir,".open-next","assets");
  const chunks=join(root,"_next","static","chunks");
  const polyfills=readdirSync(chunks).find(n=>/^polyfills-[a-f0-9]+\.js$/.test(n));
  assert.ok(polyfills);
  const path="/_next/static/chunks/"+polyfills;
  // Check the exact previously failing script and route in every phase.
  // A request can land on either adjacent version during propagation.
  for(const phase of ["assets","routes","portal"]){
    const mf=new Miniflare(convert({...options,bindings:{
      AUTH_RATE_LIMIT_KEY:randomBytes(32).toString("hex"),IF_PORTAL_ORIGIN:site,IF_PORTAL_PHASE:phase
    }}));
    try{
      const db=await mf.getD1Database("RELEASE_DB");
      const read=async (p,status=200)=>{
        const r=await mf.dispatchFetch(site+p,{redirect:"manual"});
        assert.equal(r.status,status,phase+" "+p);
        return r;
      };
      await read(path,503);
      await db.prepare("CREATE TABLE site_release(origin TEXT PRIMARY KEY,enabled INTEGER)").run();
      await db.prepare("INSERT INTO site_release VALUES (?,1)").bind(site).run();
      for(const name of [path,"/app.js","/wordmark.png","/styles.css","/if-sigorta-logo.png"]) {
        const data=Buffer.from(await (await read(name)).arrayBuffer());
        assert.ok(data.equals(readFileSync(join(root,name))),phase+" "+name);
      }
      const home=await (await read("/")).text();
      if(phase==="portal")assert.ok(home.includes("/_next/static/"));
      else assert.ok(home===readFileSync(join(root,"previous-entry.html"),"utf8"));
      await read("/previous-entry.html",404);
      if(phase==="assets"){
        const old=await read("/demande/etape-2",302);
        assert.equal(old.headers.get("location"),site+"/#request");
      }else{
        const step=await (await read("/demande/etape-2")).text();
        assert.ok(step.includes("/_next/static/")&&!step.includes("NEXT_REDIRECT"));
        assert.ok((await (await read("/admin/connexion")).text()).includes("Connexion agent"));
      }
      await db.prepare("UPDATE site_release SET enabled=0").run();
      await read("/",503);
      await read("/app.js",503);
      await read(path,503);
      console.log(phase,"phase passed. Both asset sets and their release gate verified.");
    }finally{await mf.dispose();}
  }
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
  assert.ok((await page("/activation")).includes("Activation du compte"));
  await call("/admin/acces",{status:307});
  await call("/admin/if-auto",{status:307});
  const jump=await call("/tracking?code=if-demo&phone=000",{status:302});
  assert.equal(jump.headers.get("location"),site+"/suivi?code=IF-DEMO");
  const loggedOut=await call("/admin/dashboard",{status:307});
  assert.equal(new URL(loggedOut.headers.get("location"),site).pathname,"/admin/connexion");
  await page("/admin/dashboard",true);
  assert.ok((await page("/admin/acces",true)).includes("Accès des partenaires"));
  const observation=await page("/admin/if-auto",true);
  assert.match(observation,/Émission verrouillée/);
  assert.match(observation,/File d’observation/);
  assert.ok(observation.includes('href="/admin/dossiers?status=payment_confirmed"'));
  assert.doesNotMatch(observation,/compteurs sont indisponibles|Historique non connecté/);
  assert.ok(!observation.includes(requestCode));
  await page("/admin/comptabilite",true);
  assert.ok((await page("/admin/dossiers",true)).includes(requestCode));
  assert.ok((await page(request.replace("/api/admin/requests/","/admin/dossiers/"),true)).includes(requestCode));
  console.log("Original compiled portal, static assets, public routes, role redirects and authenticated D1 views passed.");
}
