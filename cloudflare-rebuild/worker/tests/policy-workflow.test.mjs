import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import worker from "../src/index.ts";

function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) sqlite.exec(readFileSync(join(dir,name),"utf8"));
  sqlite.exec("INSERT INTO auth_identities VALUES ('admin','admin',1),('agent','agent',1);" +
    "INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('c','Test','Test','Test','1990-01-01','male','TR','90','5550000000','Test','1');" +
    "INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source) VALUES ('r','IF-TEST','c','TEST',2,30,12345,'payment_confirmed',0,'direct');" +
    "INSERT INTO insurance_companies(id,name) VALUES ('company','Synthetic');" +
    "INSERT INTO insurance_cost_rates(id,insurance_company_id,min_age,max_age,duration_years,real_cost_minor,effective_from) VALUES ('rate','company',0,120,2,10000,'2020-01-01');");
  const now=Math.floor(Date.now()/1000), tokens={admin:"a".repeat(64),agent:"b".repeat(64)};
  for (const [user,token] of Object.entries(tokens)) sqlite.prepare("INSERT INTO auth_sessions VALUES (?,?,?,?,NULL)")
    .run(createHash("sha256").update(token).digest("hex"),user,now-1,now+3600);
  const DB={prepare(sql){let args=[];return{sql,get args(){return args;},bind(...v){args=v;return this;},
    async first(){return sqlite.prepare(sql).get(...args)??null;},async all(){return{results:sqlite.prepare(sql).all(...args)};}};},
    async batch(stmts){sqlite.exec("BEGIN");try{for(const s of stmts)sqlite.prepare(s.sql).run(...s.args);sqlite.exec("COMMIT");}
      catch(e){sqlite.exec("ROLLBACK");throw e;}return[];}};
  const objects=new Map(),env={APP_ENV:"preview",ALLOWED_ORIGINS:"https://preview.test",AUTH_ORIGIN:"https://preview.test",
    ENABLE_PREVIEW_AUTH:"true",ENABLE_PREVIEW_STAFF:"true",ENABLE_PREVIEW_PAYMENTS:"true",ENABLE_PREVIEW_DOWNLOADS:"true",DB,
    DOCUMENTS:{async put(key,bytes){objects.set(key,bytes);return{key};},async get(key){const b=objects.get(key);return b?{body:new Response(b).body,size:b.byteLength}:null;}}};
  const call=(path,user,method="GET",body,contentType)=>worker.fetch(new Request("https://preview.test"+path,{method,
    headers:{origin:"https://preview.test",cookie:"__Host-if_session="+tokens[user],...(contentType?{"content-type":contentType}:{})},
    ...(body===undefined?{}:{body})}),env);
  const status=(user,body)=>call("/api/admin/requests/r/status",user,"POST",JSON.stringify(body),"application/json");
  const policy=(year,operation=randomUUID(),user="admin")=>{const form=new FormData();
    for(const [k,v] of Object.entries({operationId:operation,policyStartDate:"2026-01-01",policyEndDate:"2028-01-01"}))form.set(k,v);
    if(year)form.set("year"+year,new Blob(["%PDF-1.7 synthetic "+year],{type:"application/pdf"}),"test.pdf");
    return call("/api/admin/requests/r/policy",user,"POST",form);};
  return{sqlite,call,status,policy};
}
test("policy workflow freezes cost, enforces assignment and adopts each year",async t=>{
  const f=fixture(t);
  assert.equal((await f.status("agent",{action:"start_policy",insuranceCompanyId:"company"})).status,403);
  assert.equal((await f.status("admin",{action:"start_policy",insuranceCompanyId:"company"})).status,200);
  assert.equal(f.sqlite.prepare("SELECT actual_insurance_cost_minor FROM insurance_requests").get().actual_insurance_cost_minor,10000);
  assert.throws(()=>f.sqlite.exec("UPDATE insurance_requests SET actual_insurance_cost_minor=1"));
  assert.equal((await f.policy(1,randomUUID(),"agent")).status,403);
  const op=randomUUID(), first=await f.policy(1,op);
  assert.equal(first.status,200);assert.equal((await first.json()).completed,false);
  assert.equal((await f.policy(1,op)).status,200);
  const second=await f.policy(2);assert.equal(second.status,200);assert.equal((await second.json()).completed,true);
  const renewal=f.sqlite.prepare("SELECT id FROM insurance_renewals WHERE request_id='r'").get();
  assert.ok(renewal);
  assert.equal(f.sqlite.prepare("SELECT template FROM notification_outbox WHERE request_id='r'").get().template,"policy_available");
  assert.equal((await f.call("/api/admin/renewals/"+renewal.id+"/interest","admin","POST")).status,200);
  assert.equal((await f.call("/api/admin/renewals/"+renewal.id+"/contact","admin","POST")).status,200);
  assert.equal(f.sqlite.prepare("SELECT status FROM insurance_renewals WHERE id=?").get(renewal.id).status,"interested");
  assert.equal((await f.status("admin",{action:"cancel_request"})).status,409);
  const policy=f.sqlite.prepare("SELECT id FROM insurance_policies WHERE policy_year=2").get();
  assert.equal((await f.call("/api/admin/requests/r/policies/"+policy.id,"admin")).status,200);
});
