import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, join, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { strict as assert } from "node:assert";
import { pathToFileURL } from "node:url";
import { mock } from "node:test";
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
  if(file==="app/admin/(protected)/if-auto/page.tsx"){
    assert.match(old,/Presentation-only release/);
    assert.equal(current,read(join(import.meta.dirname,"if-auto-page.tsx")).replaceAll("\r\n","\n"));
    assert.ok(current.includes('await requireRole(["admin"])') && current.includes('await getIfAutoOverview()'));
    continue;
  }
  if(old!==current&&JSON.stringify(markup(file,old))!==JSON.stringify(markup(file,current)))differences.push(file);
}
assert.deepEqual(differences,[],"Original JSX changed: "+differences.join(", "));
for(const file of ["app/globals.css","app/layout.tsx","app/page.tsx","public/if-sigorta-hero.jpeg","public/if-sigorta-logo.png","public/if-sigorta-logo-light.png","public/brand/if-sigorta-wordmark.png"]){
  assert.equal(git(["rev-parse",original+":"+file]).trim(),git(["hash-object","--path="+file,join(build,file)]).trim(),file);
}
console.log(pages.length,"routes,",components.length-1,"original JSX modules, IF AUTO dashboard and home page assets verified.");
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
for(const table of ["insurer_request_events","insurance_nationality_rates","accounting_capture_metadata"]){
  assert.throws(()=>scope(table,partner));
  assert.throws(()=>scope(table,{role:"agent",user:{id:"agent"}}));
}
db.exec("INSERT INTO imported_notifications(id,request_id,template,status,attempts,created_at) VALUES ('past','old','policy_available','sent',1,'2026-01-01')");
assert.equal(db.prepare("SELECT count(*) n FROM ("+views.notification_outbox+") WHERE id='past'").get().n,1);
assert.equal(db.prepare("SELECT count(*) n FROM notification_outbox").get().n,0);
db.exec(`INSERT INTO insurer_request_events(id,request_id,event_type,snapshot) VALUES (-1,'old','delete','{"id":"old","status":"cancelled"}')`);
assert.equal(decode(db.prepare(views.insurer_request_events).get()).snapshot.status,"cancelled");
assert.throws(()=>scope("internal_notes",partner));
assert.throws(()=>scope("insurance_requests",{...partner,partnerId:null}));
assert.throws(()=>scope("request_notes",partner));
const filter=scope("insurance_requests",partner);
assert.deepEqual(filter.params,["p"]);
assert.equal(db.prepare("SELECT count(*) n FROM (SELECT 'other' partner_id,'partner' source) WHERE "+filter.sql).get(...filter.params).n,0);
const row=decode({client:'{"first_name":"Test"}',is_active:1,has_kimlik:0});
assert.deepEqual(row,{client:{first_name:"Test"},is_active:true,has_kimlik:false});
console.log(Object.keys(views).length,"D1 projections, partner isolation and deployment dependencies verified.");

// Exercise the staged browser adapter with the shapes supplied by step 5,
// tracking, and the partner dashboard. No network calls or real transfers.
const { sendReceipt, sendPartnerReceipt } = await import(pathToFileURL(join(build,"lib/cloudflare/portal.ts")).href);
const transport = mock.method(globalThis,"fetch",async () => Response.json({success:true}));
try {
  const file = new File(["synthetic"],"example.pdf",{type:"application/pdf"});
  const tracking = {requestCode:"IF-2026-00000000",whatsappCountryCode:"+90",whatsappNumber:"5550000000"};
  const form = {...tracking,requestId:crypto.randomUUID(),passportNumber:"SYNTHETIC"};
  await sendReceipt(file,form);
  await sendReceipt(file,tracking);
  await sendPartnerReceipt(file,form.requestId);
  const calls = transport.mock.calls.map(c=>c.arguments);
  assert.equal(calls.length,3);
  for(const [url,options] of calls.slice(0,2)){
    assert.equal(url,"/api/tracking/payment-receipt");
    assert.equal(options.method,"POST");
    assert.equal(options.mode,"same-origin");
    const data=options.body;
    assert.deepEqual([...data.keys()].sort(),["file","operationId","requestCode","whatsappCountryCode","whatsappNumber"]);
    for(const [field,value] of Object.entries(tracking))assert.equal(data.get(field),value);
    assert.equal(data.get("file").name,file.name);
  }
  const operation = calls[0][1].body.get("operationId");
  assert.match(operation,/^[0-9a-f-]{36}$/);
  assert.equal(calls[1][1].body.get("operationId"),operation);
  assert.equal(calls[2][0],"/api/partner/requests/"+form.requestId+"/payment");
  assert.deepEqual([...calls[2][1].body.keys()].sort(),["file","operationId"]);
  assert.notEqual(calls[2][1].body.get("operationId"),operation);
} finally {
  transport.mock.restore();
}
console.log("Step 5, tracking and partner receipt routes and retry keys verified.");
