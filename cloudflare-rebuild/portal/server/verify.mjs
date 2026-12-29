import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, join, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { strict as assert } from "node:assert";
import { views, scope, decode } from "./records.ts";
const original="4749d6167250fa1f7e48794e11a9f8bee661ea55";
const root=resolve(import.meta.dirname,"../../..");
const build=resolve(process.argv[2]??join(import.meta.dirname,"../.build/server"));
const ts=createRequire(join(build,"package.json"))("typescript");
const read=p=>readFileSync(p,"utf8");
const git=(args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",maxBuffer:16000000});
const source=git(["ls-tree","-r","--name-only",original,"app","components","public"]).trim().split("\n");
const pages=source.filter(n=>n.endsWith("/page.tsx"));
assert.equal(pages.length,46);
const components=source.filter(n=>n.endsWith(".tsx")&&!n.startsWith("app/api/")&&existsSync(join(build,n)));
function markup(file,code){
  const root=ts.createSourceFile(file,code,ts.ScriptTarget.Latest);
  const result=[];
  function visit(node){
    if(ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node)||ts.isJsxFragment(node)){
      result.push(node.getText(root));
    }else ts.forEachChild(node,visit);
  }
  visit(root);
  return result;
}
for(const name of pages)assert.ok(existsSync(join(build,name)),name);
const changed=new Set(git(["diff","--name-only",original,"--","app","components"]).trim().split("\n"));
const differences=[];
for(const file of components){
  const old=(changed.has(file)?git(["show",original+":"+file]):read(join(root,file))).replaceAll("\r\n","\n");
  const current=read(join(build,file)).replaceAll("\r\n","\n");
  if(old!==current&&JSON.stringify(markup(file,old))!==JSON.stringify(markup(file,current)))differences.push(file);
}
assert.deepEqual(differences,[],"Original JSX changed: "+differences.join(", "));
for(const file of ["app/globals.css","app/layout.tsx","app/page.tsx","public/if-sigorta-hero.jpeg","public/if-sigorta-logo.png","public/if-sigorta-logo-light.png","public/brand/if-sigorta-wordmark.png"]){
  assert.equal(git(["rev-parse",original+":"+file]).trim(),git(["hash-object","--path="+file,join(build,file)]).trim(),file);
}
console.log(pages.length,"routes,",components.length,"original JSX modules and home page assets verified.");
for(const folder of ["app","components","lib",".next/static"]){
  const base=join(build,folder);
  if(!existsSync(base))continue;
  for(const f of readdirSync(base,{recursive:true})){
    if(!/\.(?:js|tsx?|css)$/.test(f))continue;
    assert.doesNotMatch(read(join(base,f)),/supabase\.(?:co|com)|@supabase\/|NEXT_PUBLIC_SUPABASE/i,f.split(sep).join("/"));
  }
}
const db=new DatabaseSync(":memory:");
const dir=join(root,"cloudflare-rebuild/worker/migrations");
for(const file of readdirSync(dir).filter(n=>n.endsWith(".sql")).sort()) db.exec(read(join(dir,file)));
const admin={role:"admin",user:{id:"a"}},partner={role:"partner",partnerId:"p",user:{id:"b"}};
for(const [table,sql] of Object.entries(views)) {
  try{
    const where=scope(table,admin);
    db.prepare("SELECT * FROM ("+sql+") v WHERE "+where.sql+" LIMIT 1").all(...where.params);
  }catch(e){throw Error(table+" "+e.message);}
}
assert.throws(()=>scope("auth_credentials",admin));
assert.throws(()=>scope("internal_notes",partner));
assert.throws(()=>scope("insurance_requests",{...partner,partnerId:null}));
assert.throws(()=>scope("request_notes",partner));
const filter=scope("insurance_requests",partner);
assert.deepEqual(filter.params,["p"]);
assert.equal(db.prepare("SELECT count(*) n FROM (SELECT 'other' partner_id,'partner' source) WHERE "+filter.sql).get(...filter.params).n,0);
const row=decode({client:'{"first_name":"Test"}',is_active:1,has_kimlik:0});
assert.deepEqual(row,{client:{first_name:"Test"},is_active:true,has_kimlik:false});
console.log(Object.keys(views).length,"D1 projections, partner isolation and deployment dependencies verified.");
