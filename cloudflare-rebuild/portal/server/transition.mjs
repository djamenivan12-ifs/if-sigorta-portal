import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";

// Keep the public assets of the December 28 release available for browsers
// with an open application while Cloudflare distributes the new routes.
const previous="bd44661c9c7b36ccec741bf54e1410de58b96777";
const worker=resolve(import.meta.dirname,"../../worker");
const dir=resolve(process.argv[2]);
const old=join(dir,".prior-public");
const assets=join(dir,".open-next","assets");
assert.ok(existsSync(join(dir,".if-portal-candidate"))&&!existsSync(join(dir,".if-portal-server")));
assert.ok(existsSync(join(assets,"_next","static")));
const config=JSON.parse(readFileSync(join(dir,"wrangler.jsonc"),"utf8"));
assert.equal(config.vars.IF_PORTAL_PHASE,"portal");
assert.equal(config.name,"if-sigorta-api");
assert.equal(config.assets.run_worker_first,true);
assert.equal(config.assets.html_handling,"none");
assert.ok(!config.routes&&!config.route&&!config.workers_dev&&!config.preview_urls);
const names=["accounting-summary.js","app.js","hero.jpeg","index.html","operations.js","price-grids.css",
  "price-grids.js","pricing-directory.js","pricing.js","setup-status.js","styles.css","wordmark.png"];
mkdirSync(join(old,"public"),{recursive:true});
for(const name of [...names,"_headers"]){
  const data=execFileSync("git",["show",previous+":cloudflare-rebuild/worker/public/"+name],{cwd:worker});
  writeFileSync(join(old,"public",name),data);
}
for(const name of ["wrangler.release.jsonc","wrangler.migration.jsonc"])
  writeFileSync(join(old,name),readFileSync(join(worker,name)));
execFileSync(process.execPath,[join(worker,"scripts","prepare-release.mjs")],{cwd:old});
for(const name of names){
  const data=readFileSync(join(old,".wrangler","release-public",name));
  if(/\.(?:css|html|js)$/.test(name))
    assert.doesNotMatch(data.toString(),/supabase\.(?:co|com)|@supabase\/|workers\.dev/i);
  writeFileSync(join(assets,name==="index.html"?"previous-entry.html":name),data);
}
for(const phase of ["assets","routes"]){
  const profile={...config,vars:{...config.vars,IF_PORTAL_PHASE:phase}};
  writeFileSync(join(dir,"wrangler."+phase+".jsonc"),JSON.stringify(profile,null,2));
}
console.log("Prepared 12 prior public assets, staged route profiles and complete Next.js release.");
