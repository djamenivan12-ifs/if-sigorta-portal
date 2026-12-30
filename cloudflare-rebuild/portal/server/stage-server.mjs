import fs from "node:fs";
import {createRequire} from "node:module";
import {resolve,relative,dirname,join,sep} from "node:path";
import assert from "node:assert/strict";
const here=import.meta.dirname, root=resolve(here,"../../..");
const candidate=process.argv.includes("--candidate");
const build=resolve(process.argv[2]??join(here,candidate?"../.build/candidate":"../.build/server"));
const origin="https://ifsigorta.com";
const candidateSource=source=>source.replaceAll("https://if-sigorta-api-preview.djamenivan12.workers.dev",origin)
  .replaceAll("https://if-sigorta-next-preview.djamenivan12.workers.dev",origin);
const get=n=>fs.readFileSync(n,"utf8");
const put=(name,source)=>{
  const dest=resolve(build,name);
  assert.ok(dest.startsWith(build+sep));
  fs.mkdirSync(dirname(dest),{recursive:true});
  fs.writeFileSync(dest,source);
};
fs.mkdirSync(build,{recursive:true});
const marker=join(build,candidate?".if-portal-candidate":".if-portal-server");
assert.ok(!fs.existsSync(join(build,candidate?".if-portal-server":".if-portal-candidate")),"Use separate preview and release build directories");
if(!fs.existsSync(marker)){
  assert.ok(fs.readdirSync(build).every(n=>["node_modules","package.json","package-lock.json"].includes(n)),"Use an empty staging directory");
  fs.writeFileSync(marker,"IF Sigorta original server build",{flag:"wx"});
}
for(const file of ["package.json","package-lock.json"])put(file,get(join(here,file)));
if(process.argv.includes("--prepare"))process.exit(0);
const require=createRequire(join(build,"package.json")),ts=require("typescript");
const files=new Set();
const extensions=[
  ["app/admin/(protected)/acces/page.tsx","access-page.tsx"],
  ["app/activation/page.tsx","activation-page.tsx"],
  ["components/AccessPanel.tsx","access-panel.tsx"],
  ["components/IfAutoReservations.tsx","if-auto-reservations.tsx"],
  ["components/Activation.tsx","activation-form.tsx"],
];
const overrides=new Map([
  ...extensions,
  ["app/admin/(protected)/if-auto/page.tsx","if-auto-page.tsx"],
  ["lib/archives/read.ts","archives.ts"],
  ["lib/auth/getVerifiedUser.ts","session.ts"],["lib/cloudflare/server.ts","server.ts"],
  ["lib/cloudflare/queries.ts","queries.ts"],["lib/cloudflare/records.ts","records.ts"],
  ["lib/cloudflare/collectRows.ts","../../../lib/supabase/collectRows.ts"],
  ["lib/cloudflare/readAll.ts","../../../lib/supabase/readAll.ts"],
  ["lib/cloudflare/listAllUsers.ts","../../../lib/supabase/listAllUsers.ts"],
]);
const pathOf=name=>overrides.has(name)?resolve(here,overrides.get(name)):join(root,name);
function adapt(name,source) {
  if(candidate&&(name==="lib/auth/getVerifiedUser.ts"||name==="lib/cloudflare/server.ts"))source=candidateSource(source);
  if(name==="lib/archives/worker.ts") source=source.slice(0,source.indexOf("export function sourceFiles"));
  if(name==="components/admin/layout/Navigation.tsx"){
    const agents='href: "/admin/agents",';
    assert.ok(source.includes(agents));
    source=source.replace(agents,'href: "/admin/acces", label: "Accès", icon: UserCog, adminOnly: true, }, { '+agents);
  }
  // Next 16.5 validates that page props cannot themselves be undefined.
  if(name.endsWith("/page.tsx")) source=source.replace("Promise<ListParams> } = {})", "Promise<ListParams> })");
  return source.replaceAll("@/lib/supabase/server","@/lib/auth/getVerifiedUser")
    .replaceAll("createServerSupabaseClient","createSessionClient")
    .replaceAll("@/lib/supabase/service","@/lib/cloudflare/server")
    .replaceAll("@/lib/supabase/","@/lib/cloudflare/")
    .replaceAll('"./service"','"./server"').replaceAll("@supabase/supabase-js","@/lib/cloudflare/server")
    .replaceAll("SupabaseClient","PortalClient").replaceAll("supabase","dataService").replaceAll("Supabase","Cloudflare");
}
function stage(name){
  if(files.has(name))return;
  assert.ok(!name.startsWith(".")&&!name.includes("..")&&!/^(app\/api|lib\/supabase)\//.test(name),name);
  files.add(name);
  if(!/\.[jt]sx?$/.test(name)){put(name,fs.readFileSync(pathOf(name)));return;}
  const source=adapt(name,get(pathOf(name)));
  assert.doesNotMatch(source,/supabase|@vercel\/|process\.env\.NEXT_PUBLIC_(?!SITE_URL\b)/i,name);
  put(name,source);
  const src=ts.createSourceFile(name,source,ts.ScriptTarget.Latest);
  function visit(n){
    const target=ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument)?n.argument.literal:
      ts.isImportDeclaration(n)||ts.isExportDeclaration(n)?n.moduleSpecifier:
      ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword?n.arguments[0]:undefined;
    if(target&&ts.isStringLiteral(target)){
      const path=target.text;
      if(path.startsWith("@/")||path.startsWith(".")){
        const prefix=path.startsWith("@/")?path.slice(2):relative(root,resolve(dirname(join(root,name)),path)).split(sep).join("/");
        const match=["",".ts",".tsx",".js","/index.ts","/index.tsx"].map(ext=>prefix+ext)
          .find(p=>fs.existsSync(pathOf(p))&&/\.[a-z]+$/i.test(p));
        assert.ok(match,"Unresolved import "+path+" from "+name);
        stage(match);
      }
    }
    ts.forEachChild(n,visit);
  }
  visit(src);
}
for(const file of ["open-next.config.ts","contracts.mjs","writes.mjs"])put(file,get(join(here,file)));
const workerDir=join(root,"cloudflare-rebuild/worker");
const profile=JSON.parse(get(join(here,"wrangler.jsonc")));
const config=get(join(here,"next.config.mjs"));
const gateway=get(join(here,"../preview.ts"));
if(candidate){
  const release=JSON.parse(get(join(workerDir,"wrangler.release.jsonc")));
  assert.equal(release.name,"if-sigorta-api");
  assert.equal(release.account_id,profile.account_id);
  assert.equal(release.workers_dev,false);
  assert.equal(release.preview_urls,false);
  assert.equal(release.assets.run_worker_first,true);
  assert.equal(release.d1_databases[0].database_name,"if-sigorta-production");
  assert.equal(release.r2_buckets[0].bucket_name,"if-sigorta-production-documents");
  assert.equal(release.r2_buckets[0].jurisdiction,"eu");
  assert.ok(!release.routes&&!release.route&&!release.services);
  release.main="worker.mjs";
  release.vars={IF_PORTAL_ORIGIN:origin,IF_PORTAL_PHASE:"portal"};
  release.compatibility_flags=profile.compatibility_flags;
  release.assets={...profile.assets,run_worker_first:true};
  put("wrangler.jsonc",JSON.stringify(release,null,2));
  put("worker.mjs",get(join(here,"candidate.mjs")));
  put("candidate-gateway.mjs",get(join(here,"candidate-gateway.mjs")));
  put("next.config.mjs",candidateSource(config));
  put("gateway.ts",candidateSource(gateway));
  stage("app/robots.ts");
}else{
  put("worker.mjs",get(join(here,"worker.mjs")));
  put("wrangler.jsonc",get(join(here,"wrangler.jsonc")));
  put("next.config.mjs",config);
  put("gateway.ts",gateway);
}
const apiFiles=candidate?fs.readdirSync(join(workerDir,"src")).filter(file=>file.endsWith(".ts")&&file!=="r2-migration.ts"):["auth.ts","environment.ts"];
for(const file of apiFiles)put("cloudflare-rebuild/worker/src/"+file,get(join(workerDir,"src",file)));
for(const file of ["lib/insurance/validatePriceRanges.ts","lib/accounting/validation.ts"]) stage(file);
for(const name of ["tsconfig.json","postcss.config.mjs","app/globals.css","app/icon.png","app/apple-icon.png"])stage(name);
for(const file of fs.readdirSync(join(root,"public"),{recursive:true})){
  if(/\.(?:jpeg|png|ico|svg|webp|jpg)$/i.test(file))stage("public/"+file.split(sep).join("/"));
}
put("public/vendor/pdfjs/pdf.worker.min.mjs",fs.readFileSync(require.resolve("pdfjs-dist/build/pdf.worker.min.mjs")));
for(const file of fs.readdirSync(join(root,"app"),{recursive:true})){
  const route=file.split(sep).join("/");
  if(!route.startsWith("api/")&&/(^|\/)(page|loading|error|not-found|layout)\.tsx$/.test(route))stage("app/"+route);
}
for(const [path] of extensions)stage(path);
console.log("Pages including access management",Array.from(files).filter(p=>p.endsWith("/page.tsx")).length,"source files",files.size);
