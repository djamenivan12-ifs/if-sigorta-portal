import fs from "node:fs";
import {createRequire} from "node:module";
import {resolve,relative,dirname,join,sep} from "node:path";
import assert from "node:assert/strict";
const here=import.meta.dirname, root=resolve(here,"../../..");
const build=resolve(process.argv[2]??join(here,"../.build/server"));
const get=n=>fs.readFileSync(n,"utf8");
const put=(name,source)=>{
  const dest=resolve(build,name);
  assert.ok(dest.startsWith(build+sep));
  fs.mkdirSync(dirname(dest),{recursive:true});
  fs.writeFileSync(dest,source);
};
fs.mkdirSync(build,{recursive:true});
const marker=join(build,".if-portal-server");
if(!fs.existsSync(marker)){
  assert.ok(fs.readdirSync(build).every(n=>["node_modules","package.json","package-lock.json"].includes(n)),"Use an empty staging directory");
  put(".if-portal-server","IF Sigorta original server build");
}
for(const file of ["package.json","package-lock.json"])put(file,get(join(here,file)));
if(process.argv.includes("--prepare"))process.exit(0);
const require=createRequire(join(build,"package.json")),ts=require("typescript");
const files=new Set();
const overrides=new Map([
  ["lib/archives/read.ts","archives.ts"],
  ["lib/auth/getVerifiedUser.ts","session.ts"],["lib/cloudflare/server.ts","server.ts"],
  ["lib/cloudflare/queries.ts","queries.ts"],["lib/cloudflare/records.ts","records.ts"],
  ["lib/cloudflare/collectRows.ts","../../../lib/supabase/collectRows.ts"],
  ["lib/cloudflare/readAll.ts","../../../lib/supabase/readAll.ts"],
  ["lib/cloudflare/listAllUsers.ts","../../../lib/supabase/listAllUsers.ts"],
]);
const pathOf=name=>overrides.has(name)?resolve(here,overrides.get(name)):join(root,name);
function adapt(name,source) {
  if(name==="lib/archives/worker.ts") source=source.slice(0,source.indexOf("export function sourceFiles"));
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
for(const file of ["next.config.mjs","open-next.config.ts","wrangler.jsonc","worker.mjs","contracts.mjs","writes.mjs"])put(file,get(join(here,file)));
for(const file of ["auth.ts","environment.ts"])put("cloudflare-rebuild/worker/src/"+file,get(join(root,"cloudflare-rebuild/worker/src",file)));
for(const file of ["lib/insurance/validatePriceRanges.ts","lib/accounting/validation.ts"]) stage(file);
put("gateway.ts",get(join(here,"../preview.ts")));
for(const name of ["tsconfig.json","postcss.config.mjs","app/globals.css","app/icon.png","app/apple-icon.png"])stage(name);
for(const file of fs.readdirSync(join(root,"public"),{recursive:true})){
  if(/\.(?:jpeg|png|ico|svg|webp|jpg)$/i.test(file))stage("public/"+file.split(sep).join("/"));
}
put("public/vendor/pdfjs/pdf.worker.min.mjs",fs.readFileSync(require.resolve("pdfjs-dist/build/pdf.worker.min.mjs")));
for(const file of fs.readdirSync(join(root,"app"),{recursive:true})){
  const route=file.split(sep).join("/");
  if(!route.startsWith("api/")&&/(^|\/)(page|loading|error|not-found|layout)\.tsx$/.test(route))stage("app/"+route);
}
console.log("Original pages",Array.from(files).filter(p=>p.endsWith("/page.tsx")).length,"source files",files.size);
