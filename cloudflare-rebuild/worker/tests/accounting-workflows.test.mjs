import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash, createHmac, randomUUID } from "node:crypto";
import worker from "../src/index.ts";

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) sql.exec(readFileSync(join(dir, name), "utf8"));
  sql.exec("INSERT INTO auth_identities VALUES ('admin','admin',1),('agent','agent',1);" +
    "INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('c','Test','Test','Test','1990-01-01','male','TR','90','5550000000','Test','1');" +
    "INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source) VALUES ('r','IF-TEST','c','TEST',1,30,12345,'payment_confirmed',0,'direct');" +
    "INSERT INTO payments(id,request_id,payment_method,expected_amount_minor,status,verified_at,verified_by) VALUES ('p','r','bank_transfer',12345,'confirmed',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'admin');" +
    "INSERT INTO insurance_companies(id,name) VALUES ('company','Synthetic');");
  const now = Math.floor(Date.now()/1000), tokens = { admin: "a".repeat(64), agent: "b".repeat(64) };
  for (const [user, token] of Object.entries(tokens)) sql.prepare("INSERT INTO auth_sessions(token_sha256,user_id,issued_at,expires_at) VALUES (?,?,?,?)")
    .run(createHash("sha256").update(token).digest("hex"), user, now-1, now+3600);
  const DB = { prepare(query) { let args = []; return { query, get args(){return args;}, bind(...v){args=v;return this;},
    async first(){return sql.prepare(query).get(...args) ?? null;}, async all(){return {results:sql.prepare(query).all(...args)};} }; },
    async batch(stmts){sql.exec("BEGIN");try{for(const s of stmts)sql.prepare(s.query).run(...s.args);sql.exec("COMMIT");}
      catch(e){sql.exec("ROLLBACK");throw e;}return[];} };
  const objects = new Map(), env = { APP_ENV:"preview", ALLOWED_ORIGINS:"https://preview.test", AUTH_ORIGIN:"https://preview.test",
    ENABLE_PREVIEW_AUTH:"true", ENABLE_PREVIEW_ACCOUNTING:"true", ENABLE_PREVIEW_DOWNLOADS:"true", ENABLE_PREVIEW_STAFF:"true", DB,
    DOCUMENTS:{async put(key, bytes){objects.set(key,bytes);return{key};},async get(key){const b=objects.get(key);return b?{body:new Response(b).body,size:b.byteLength}:null;}} };
  const call=(path,user,method="GET",body)=>worker.fetch(new Request("https://preview.test/api/"+(path.startsWith("raw/")?path.slice(4):path.startsWith("public/")?path.slice(7):"admin/"+(/^(pricing\/|settings\/|requests\/|clients\/)/.test(path)||path==="staff"?path:"accounting/"+path)),{
    method,headers:{origin:"https://preview.test",cookie:"__Host-if_session="+tokens[user],
      ...(body && !(body instanceof FormData)?{"content-type":"application/json"}:{})},
    ...(body?{body:body instanceof FormData?body:JSON.stringify(body)}:{})}),env);
  return {sql,call,env};
}

test("cash entries enforce role, balance, replay and immutable cancellation", async t => {
  const {sql,call}=fixture(t), deposit={operationId:randomUUID(),insuranceCompanyId:"company",amount:"100.00",depositDate:"2020-01-01"};
  assert.equal((await call("insurance-deposits","agent","POST",deposit)).status,403);
  assert.equal((await call("insurance-deposits","admin","POST",deposit)).status,200);
  assert.equal((await call("insurance-deposits","admin","POST",deposit)).status,200);
  assert.equal((await call("insurance-deposits","admin","POST",{...deposit,amount:"101"})).status,409);
  const withdrawal={operationId:randomUUID(),insuranceCompanyId:"company",amount:"101",withdrawalDate:"2020-01-02",reason:"Test"};
  assert.equal((await call("insurance-withdrawals","admin","POST",withdrawal)).status,409);
  withdrawal.amount="50";
  assert.equal((await call("insurance-withdrawals","admin","POST",withdrawal)).status,200);
  assert.throws(()=>sql.exec("DELETE FROM insurer_cash_entries"));
  assert.equal((await call("insurance-withdrawals","admin","PATCH",{id:withdrawal.operationId,operationId:randomUUID()})).status,200);
  assert.equal((await (await call("insurance-withdrawals","admin")).json()).rows.length,1);
});

test("only administrators can list pricing options, without private partner contact details", async t => {
  const {sql,call}=fixture(t);
  sql.exec("INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number) VALUES "+
    "('partner-x','TEST-01','Example Company','Private Manager','private@example.invalid','90','5550000000')");
  for (const path of ["pricing/partner-options","pricing/insurer-options"]){
    assert.equal((await call(path,"unknown")).status,401);
    assert.equal((await call(path,"agent")).status,403);
    assert.equal((await call(path,"admin","POST",{})).status,405);
    assert.equal((await call(path+"?offset=-1","admin")).status,400);
  }
  assert.deepEqual(await (await call("pricing/partner-options","admin")).json(),{
    success:true,hasMore:false,rows:[{id:"partner-x",name:"Example Company",code:"TEST-01",is_active:1}]
  });
  const company=await call("pricing/insurer-options","admin");
  assert.match(company.headers.get("cache-control"),/no-store/);
  assert.deepEqual((await company.json()).rows,[{id:"company",name:"Synthetic",code:null,is_active:1}]);
});

test("pricing directories include inactive history and page without omissions",async t=>{
  const {sql,call}=fixture(t);
  const insert=sql.prepare("INSERT INTO insurance_companies(id,name,is_active) VALUES (?,?,?)");
  for(let i=0;i<200;i++)insert.run("x"+i,"A"+i,i%2);
  const first=await (await call("pricing/insurer-options","admin")).json();
  const second=await (await call("pricing/insurer-options?offset=200","admin")).json();
  assert.equal(first.hasMore,true);assert.equal(second.hasMore,false);
  assert.equal(first.rows.length,200);assert.equal(second.rows.length,1);
  assert.equal(first.rows.filter(r=>!r.is_active).length,100);
  assert.equal(new Set([...first.rows,...second.rows].map(r=>r.id)).size,201);
  assert.equal(second.rows[0].id,"company");
});

test("pricing edits require current versions and record the authenticated actor", async t => {
  const {sql,call}=fixture(t), path="pricing/insurance-cost-rates";
  const fields={insurance_company_id:"company",min_age:0,max_age:120,duration_years:1,real_cost_minor:10000,effective_from:"2026-01-01",is_active:1};
  const create={operationId:randomUUID(),fields};
  assert.equal((await call(path,"agent","POST",create)).status,403);
  const created=await call(path,"admin","POST",create);assert.equal(created.status,200);
  const {id}=await created.json();
  assert.equal((await (await call(path,"admin","POST",create)).json()).id,id);
  const row=(await (await call(path,"admin")).json()).rows[0];
  const edit={operationId:randomUUID(),id,version:row.version,fields:{...fields,real_cost_minor:12000}};
  assert.equal((await call(path,"admin","PATCH",edit)).status,200);
  assert.equal((await call(path,"admin","PATCH",edit)).status,200);
  assert.equal((await call(path,"admin","PATCH",{...edit,operationId:randomUUID()})).status,409);
  const history=sql.prepare("SELECT changed_by,real_cost_minor FROM insurance_cost_rate_history").get();
  assert.equal(history.changed_by,"admin");assert.equal(history.real_cost_minor,10000);
  assert.equal(sql.prepare("SELECT actor FROM accounting_rate_actor_context").get().actor,null);
});

test("public and partner prices reject overlapping ranges", async t => {
  const {call}=fixture(t), path="pricing/public-prices";
  const fields={minimum_age:0,maximum_age:30,one_year_price_minor:10000,two_year_price_minor:20000,is_active:1};
  assert.equal((await call(path,"admin","POST",{operationId:randomUUID(),fields})).status,200);
  assert.equal((await call(path,"admin","POST",{operationId:randomUUID(),fields:{...fields,minimum_age:30,maximum_age:40}})).status,409);
});

test("service settings validate IBAN and use versioned admin updates", async t => {
  const {call}=fixture(t), data={operationId:randomUUID(),version:0,beneficiary:"Test",bankName:"Test",iban:"TR000000"};
  assert.equal((await call("settings/bank","agent","PUT",data)).status,403);
  assert.equal((await call("settings/bank","admin","PUT",data)).status,400);
  data.iban="GB82WEST12345698765432";
  assert.equal((await call("settings/bank","admin","PUT",data)).status,200);
  assert.equal((await call("settings/bank","admin","PUT",data)).status,200);
  assert.equal((await call("settings/bank","admin","PUT",{...data,operationId:randomUUID()})).status,409);
  assert.equal((await (await call("public/bank-settings","admin")).json()).iban,data.iban);
});

test("staff provisioning binds partner identity and never stores plaintext", async t => {
  const {sql,call}=fixture(t), body={operationId:randomUUID(),role:"partner",name:"Synthetic",
    companyName:"Test Company",email:"partner@example.test",countryCode:"90",phone:"5550000000",password:"Synthetic-password-123"};
  assert.equal((await call("staff","agent","POST",body)).status,403);
  assert.equal((await call("staff","admin","POST",body)).status,200);
  assert.equal((await call("staff","admin","POST",body)).status,200);
  assert.equal((await call("staff","admin","POST",{...body,password:"Different-password-123"})).status,409);
  assert.equal(sql.prepare("SELECT auth_user_id FROM partners").get().auth_user_id,body.operationId);
  assert.ok(!sql.prepare("SELECT payload_json FROM accounting_operations WHERE id=?").get(body.operationId).payload_json.includes(body.password));
  assert.equal((await call("staff","admin","PATCH",{operationId:randomUUID(),id:body.operationId,active:false,expectedActive:true})).status,200);
});

test("notes enforce assignment, ownership and revision history", async t => {
  const {sql,call}=fixture(t),path="requests/r/notes",note={id:randomUUID(),content:"Synthetic note"};
  assert.equal((await call(path,"agent","POST",note)).status,404);
  assert.equal((await call(path,"admin","POST",note)).status,201);
  assert.equal((await call(path,"admin","POST",note)).status,200);
  sql.exec("UPDATE insurance_requests SET assigned_agent_id='agent' WHERE id='r'");
  assert.equal((await call(path+"/"+note.id,"agent","PATCH",{content:"Changed",version:1})).status,403);
  assert.equal((await call(path+"/"+note.id,"admin","PATCH",{content:"Changed",version:1})).status,200);
  assert.equal((await call(path+"/"+note.id,"admin","PATCH",{content:"Stale",version:1})).status,409);
  assert.equal(sql.prepare("SELECT content FROM internal_note_revisions").get().content,"Synthetic note");
  assert.equal((await call(path+"/"+note.id,"admin","DELETE",{version:2})).status,200);
});

test("reports scope agents and generate PDF and XLSX downloads", async t => {
  const {sql,call}=fixture(t);
  const get=(path,user)=>call("raw/admin/"+path,user);
  assert.equal((await get("reports/monthly?year=2019&month=1","admin")).status,400);
  const current=new Date(Date.now()+10800000).toISOString().slice(0,7).split("-");
  const period="reports/monthly?year="+current[0]+"&month="+current[1];
  assert.equal((await (await get(period+"&format=json","agent")).json()).counts.total,0);
  const report=await get(period,"admin");
  assert.equal(report.headers.get("content-type"),"application/pdf");
  assert.ok((await report.text()).startsWith("%PDF-1.4"));
  sql.exec("UPDATE insurance_requests SET assigned_agent_id='agent' WHERE id='r'");
  const sheet=await get("exports/dossiers?q=TEST","agent"),bytes=new Uint8Array(await sheet.arrayBuffer());
  assert.equal(sheet.status,200);assert.equal(bytes[0],0x50);assert.equal(bytes[1],0x4b);
  assert.ok(new TextDecoder().decode(bytes).includes("IF-TEST"));
  sql.exec("UPDATE insurance_requests SET assigned_agent_id='admin' WHERE id='r'");
  const foreign=await get("exports/dossiers?q=TEST","agent");
  assert.ok(!(new TextDecoder().decode(await foreign.arrayBuffer())).includes("IF-TEST"));
});

test("notification delivery is disabled by default and signed callbacks are scoped", async t => {
  const {sql,call,env}=fixture(t);
  sql.exec("INSERT INTO notification_outbox(id,event_key,request_id,template,status,provider_id) VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','event','r','policy_available','failed','wamid.test')");
  assert.equal((await call("raw/admin/notifications/process","admin","POST")).status,503);
  assert.equal((await call("raw/admin/notifications/diagnostics","agent")).status,403);
  assert.equal((await call("raw/admin/notifications/retry","admin","POST",{id:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",reason:"Test"})).status,400);
  env.WHATSAPP_APP_SECRET="synthetic-secret";env.WHATSAPP_PHONE_NUMBER_ID="123";
  const body=JSON.stringify({object:"whatsapp_business_account",entry:[{changes:[{value:{metadata:{phone_number_id:"123"},
    statuses:[{id:"wamid.test",status:"delivered",timestamp:"1700000000"}]}}]}]});
  const send=signature=>worker.fetch(new Request("https://preview.test/api/webhooks/whatsapp",{method:"POST",
    headers:{"x-hub-signature-256":signature},body}),env);
  assert.equal((await send("sha256="+"0".repeat(64))).status,403);
  assert.equal((await send("sha256="+createHmac("sha256",env.WHATSAPP_APP_SECRET).update(body).digest("hex"))).status,200);
  assert.equal(sql.prepare("SELECT status FROM notification_delivery_events").get().status,"delivered");
  assert.equal((await call("raw/admin/notifications/retry","admin","POST",{id:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",reason:"Verified",providerConfirmedNotDelivered:true})).status,409);
  sql.exec("UPDATE notification_outbox SET provider_id=NULL WHERE id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'");
  assert.equal((await call("raw/admin/notifications/retry","admin","POST",{id:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",reason:"Verified",providerConfirmedNotDelivered:true})).status,200);
});

test("refunds adopt private proof, limit the amount and preserve void history", async t => {
  const {sql,call}=fixture(t), op=randomUUID(), day=new Date(Date.now()+10800000).toISOString().slice(0,10);
  const values={operationId:op,paymentId:"p",amount:"100.00",date:day,method:"bank_transfer",reason:"Test",reference:"TEST"};
  const form=()=>{const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,v);
    f.set("proof",new Blob(["%PDF-1.7 synthetic"],{type:"application/pdf"}),"test.pdf");return f;};
  assert.equal((await call("refunds","admin","POST",form())).status,200);
  assert.equal((await call("refunds","admin","POST",form())).status,200);
  assert.equal((await call("refunds/"+op+"/proof","agent")).status,403);
  assert.equal((await call("refunds/"+op+"/proof","admin")).status,200);
  const over=new FormData();for(const [k,v] of Object.entries({...values,operationId:randomUUID(),amount:"24"}))over.set(k,v);
  assert.equal((await call("refunds","admin","POST",over)).status,409);
  assert.throws(()=>sql.exec("UPDATE payments SET expected_amount_minor=999 WHERE id='p'"));
  assert.equal((await call("refunds","admin","PATCH",{id:op,reason:"Correction"})).status,200);
  assert.equal(sql.prepare("SELECT count(*) n FROM client_refund_voids").get().n,1);
});

test("accounting reads are admin-only and reject invalid periods or unknown companies",async t=>{
  const {call}=fixture(t);
  for(const endpoint of ["summary","refundable"]){
    assert.equal((await call(endpoint,"unknown")).status,401);
    assert.equal((await call(endpoint,"agent")).status,403);
    assert.equal((await call(endpoint,"admin","POST",{})).status,405);
    assert.match((await call(endpoint,"admin")).headers.get("cache-control"),/no-store/);
  }
  for(const filter of ["from=2024-02-30","from=2024-02-01&to=2024-01-31","to=2999-01-01","company=bad%20id"])
    assert.equal((await call("summary?"+filter,"admin")).status,400);
  assert.equal((await call("summary?company=nonexistent","admin")).status,404);
});

test("confirmed receipts and margin are separate from insurer movements and provisional costs",async t=>{
  const {sql,call}=fixture(t);
  const summary=async(filter="")=>(await call("summary"+filter,"admin")).json();
  sql.exec("UPDATE payments SET verified_at='2024-01-31T21:00:00.000Z';"+
    "UPDATE insurance_requests SET status='policy_preparation',insurance_company_id='company',"+
    "actual_insurance_cost_minor=4000,insurance_company_selected_at='2024-02-02T00:00:00Z';"+
    "INSERT INTO insurance_companies(id,name) VALUES ('other','Other')");
  const deposit={operationId:randomUUID(),insuranceCompanyId:"company",amount:"200.00",depositDate:"2024-01-01"};
  assert.equal((await call("insurance-deposits","admin","POST",deposit)).status,200);
  const withdrawal={operationId:randomUUID(),insuranceCompanyId:"company",amount:"50",withdrawalDate:"2024-02-01",reason:"Test"};
  assert.equal((await call("insurance-withdrawals","admin","POST",withdrawal)).status,200);
  const period="?company=company&from=2024-02-01&to=2024-02-01";
  const prepared=await summary(period);
  assert.equal(prepared.period.collected,12345);assert.equal(prepared.period.margin,0);
  assert.equal(prepared.current.committed,4000);assert.equal(prepared.current.available,15000);
  sql.exec("UPDATE insurance_requests SET status='policy_available'");
  const issued=await summary(period);
  assert.deepEqual(issued.period,{collected:12345,refunds:0,net:12345,policyRevenue:12345,policyCost:4000,margin:8345});
  assert.deepEqual(issued.current,{withdrawals:5000,deposits:20000,consumed:4000,committed:0,available:11000});
  assert.equal((await summary("?from=2024-01-01&to=2024-01-31")).period.collected,0);
  assert.equal((await summary("?company=other")).current.available,0);
  assert.equal((await call("insurance-withdrawals","admin","PATCH",{operationId:randomUUID(),id:withdrawal.operationId})).status,200);
  assert.equal((await summary()).current.available,16000);
});

test("refund lookup hides contacts and tracks outstanding cancellations, partial refunds and voids",async t=>{
  const {sql,call}=fixture(t),get=async path=>(await call(path,"admin")).json();
  const day=new Date(Date.now()+10800000).toISOString().slice(0,10);
  assert.equal((await get("refundable")).rows.length,0);
  assert.deepEqual((await get("refundable?code=if-test")).rows,[{paymentId:"p",requestCode:"IF-TEST",paidOn:day,remaining:12345}]);
  sql.exec("UPDATE insurance_requests SET status='cancelled'");
  assert.equal((await get("summary")).checks.cancelledWithBalance,1);
  const id=randomUUID(),body={operationId:id,paymentId:"p",date:day,amount:"23.45",method:"cash",reason:"Demo",reference:"TEST"};
  const refund=values=>{
    const form=new FormData();
    for(const [k,v] of Object.entries(values))form.set(k,v);
    return call("refunds","admin","POST",form);
  };
  assert.equal((await refund(body)).status,200);
  assert.equal((await get("refundable")).rows[0].remaining,10000);
  assert.equal((await get("summary")).period.net,10000);
  assert.equal((await get("refunds")).rows[0].request_code,"IF-TEST");
  const cancel=reason=>call("refunds","admin","PATCH",{id,reason});
  assert.equal((await cancel("Correction")).status,200);
  assert.equal((await cancel("Correction")).status,200);
  assert.equal((await cancel("Other")).status,409);
  assert.equal((await get("summary")).period.refunds,0);
  assert.equal((await get("refundable")).rows[0].remaining,12345);
  assert.equal((await refund({...body,operationId:randomUUID(),amount:"123.45"})).status,200);
  assert.equal((await get("refundable")).rows.length,0);
  assert.equal((await get("summary")).checks.cancelledWithBalance,0);
});

test("missing costs, missing payment dates and unconfirmed policies cannot imply a known margin",async t=>{
  const {sql,call}=fixture(t);
  sql.exec("UPDATE insurance_requests SET status='policy_available';UPDATE payments SET verified_at=NULL");
  const data=await (await call("summary","admin")).json();
  assert.equal(data.period.net,null);assert.equal(data.period.margin,null);assert.equal(data.current.available,null);
  assert.equal(data.checks.undatedPayments,1);assert.equal(data.checks.incompleteCosts,1);
  sql.exec("UPDATE payments SET status='waiting'");
  assert.equal((await (await call("summary","admin")).json()).checks.unpaidPolicies,1);
});
