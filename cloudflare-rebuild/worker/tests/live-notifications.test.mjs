import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { openSite, siteOrigin } from "../src/environment.ts";
import { processNotifications, whatsappWebhook } from "../src/notifications.ts";
import { authorizeRelease } from "../src/release.ts";

const since=String(Math.floor(Date.now()/1000)-5);
const mail={MAIL_ENABLED_FROM:since,RESEND_API_KEY:"re_"+"x".repeat(23),RESEND_FROM_EMAIL:"notifications@ifsigorta.com",ADMIN_NOTIFICATION_EMAIL:"office@example.invalid"};
const wa={WHATSAPP_ENABLED_FROM:since,WHATSAPP_PHONE_NUMBER_ID:"12345678901234",WHATSAPP_ACCESS_TOKEN:"x".repeat(50)};
function fixture(t){
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  const folder=join(import.meta.dirname,"../migrations");
  for(const file of readdirSync(folder).filter(n=>n.endsWith(".sql")).sort())db.exec(readFileSync(join(folder,file),"utf8"));
  db.exec(`CREATE TABLE IF NOT EXISTS site_release(origin TEXT,enabled INTEGER);
  INSERT INTO site_release(origin,enabled) VALUES ('https://ifsigorta.com',1);
  INSERT INTO auth_identities VALUES ('admin','admin',1),('agent','agent',1),('user','partner',1);
  INSERT INTO auth_credentials(user_id,email,scheme,salt_hex,hash_hex)
    SELECT id,id||'@example.invalid','scrypt-v1',lower(hex(randomblob(16))),lower(hex(randomblob(32))) FROM auth_identities;
  INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id)
    VALUES ('p','p','Agency','Test','user@example.invalid','90','5550001111','user');
  INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number)
    VALUES ('c','Test','Client','Test','1990-01-01','male','TR','90','5550000000','Test','1');
  INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source,partner_id)
    VALUES ('direct','IF-D','c','TEST1',1,30,12345,'waiting_payment',0,'direct',NULL),
           ('broker','IF-P','c','TEST2',1,30,12345,'waiting_payment',0,'partner','p');`);
  const DB={prepare(sql){let args=[];return {bind(...v){args=v;return this;},async first(){return db.prepare(sql).get(...args)??null;}};}};
  const bindings={RELEASE_DB:DB,RELEASE_DOCUMENTS:{},AUTH_RATE_LIMIT_KEY:"b".repeat(64)};
  const send=t.mock.method(globalThis,"fetch",async(url,options)=>{
    const body=JSON.parse(options.body);
    if(url==="https://api.resend.com/emails")return Response.json({id:"msg-"+options.headers["idempotency-key"]});
    if(url==="https://graph.facebook.com/v23.0/"+wa.WHATSAPP_PHONE_NUMBER_ID+"/messages")return Response.json({messages:[{id:"wa-"+body.to}]});
    throw Error("Unexpected destination");
  });
  return {db,bindings,env:secret=>openSite({...bindings,...secret}),send};
}
test("production queues only future events for the configured channel, no duplicate or historical deliveries",async t=>{
  const {db,env,send}=fixture(t);
  db.exec(`INSERT INTO notification_outbox(id,event_key,request_id,template,created_at) VALUES
  ('old','old','direct','payment_admin','2020-01-01T00:00:00Z');
  UPDATE insurance_requests SET status='payment_review' WHERE id='direct';
  INSERT INTO insurance_policies(id,request_id,policy_year,storage_path) VALUES ('file','broker',1,'documents/v1/ok');
  UPDATE insurance_requests SET status='policy_available' WHERE id='broker';`);
  await assert.rejects(processNotifications(await env({...mail,MAIL_ENABLED_FROM:undefined})),/delivery_disabled/);
  await assert.rejects(processNotifications({...await env(mail)}),/delivery_disabled/);
  const email=await env(mail);
  await Promise.all([processNotifications(email),processNotifications(email)]);
  assert.equal(send.mock.callCount(),1);
  const first=send.mock.calls[0].arguments[1];
  assert.equal(JSON.parse(first.body).to[0],mail.ADMIN_NOTIFICATION_EMAIL);
  assert.ok(first.headers["idempotency-key"]);
  assert.equal(first.redirect,"error");
  assert.equal(db.prepare("SELECT attempts FROM notification_outbox WHERE id='old'").get().attempts,0);
  assert.deepEqual(await processNotifications(await env(wa)),{sent:1,failed:0});
  const body=JSON.parse(send.mock.calls[1].arguments[1].body);
  assert.equal(body.to,"905550001111");
  assert.equal(body.template.name,"partner_insurance_available_fr");
  assert.equal(body.template.components[0].parameters.length,3);
  assert.deepEqual(await processNotifications(await env({...mail,...wa})),{sent:0,failed:0});
  assert.equal(send.mock.callCount(),2);
});
test("assignment email follows the current assignee only, and missing policy files never result in a send",async t=>{
  const {db,env,send}=fixture(t);
  db.exec(`INSERT INTO request_assignment_operations(id,request_id,actor_id,target_id,kind) VALUES ('first','direct','admin','agent','assign'),('second','broker','admin','agent','assign');
    INSERT INTO request_assignment_operations(id,request_id,actor_id,previous_id,kind) VALUES ('unassign','broker','admin','agent','assign');
    UPDATE insurance_requests SET status='policy_available' WHERE id='broker';`);
  assert.deepEqual(await processNotifications(await env({...mail,...wa})),{sent:1,failed:2});
  assert.equal(send.mock.callCount(),1);
  const body=JSON.parse(send.mock.calls[0].arguments[1].body);
  assert.deepEqual(body.to,["agent@example.invalid"]);
  assert.match(body.subject,/IF-D/);
});
test("an ambiguous mail result is never retried and unsigned WhatsApp updates are rejected",async t=>{
  const {db,env,send,bindings}=fixture(t);
  db.exec("UPDATE insurance_requests SET status='payment_review' WHERE id='direct'");
  send.mock.mockImplementation(async()=>{throw Error("connection lost");});
  const runtime=await env(mail);
  assert.deepEqual(await processNotifications(runtime),{sent:0,failed:1});
  assert.deepEqual(await processNotifications(runtime),{sent:0,failed:0});
  assert.equal(send.mock.callCount(),1);
  const event=new Request(siteOrigin+"/api/webhooks/whatsapp",{method:"POST",body:"{}"});
  assert.equal((await whatsappWebhook(event,runtime)).status,404);
  const trusted=await authorizeRelease(event,{...bindings,...wa,WHATSAPP_WEBHOOK_VERIFY_TOKEN:"test",WHATSAPP_APP_SECRET:"test"});
  assert.equal((await whatsappWebhook(event,trusted)).status,403);
  assert.equal((await authorizeRelease(new Request(siteOrigin+"/api/auth/login",{method:"POST"}),bindings)).status,403);
});
test("partner enrolment is account-specific, invalidated on suspension and completed on credential update",t=>{
  const {db}=fixture(t);
  db.exec("INSERT INTO partner_enrolments(user_id,partner_id) VALUES ('user','p')");
  assert.throws(()=>db.exec("INSERT INTO partner_enrolments(user_id,partner_id) VALUES ('agent','p')"),/ineligible/);
  const issue="INSERT INTO account_recovery_codes(token_sha256,user_id,issued_by,issued_at,expires_at) VALUES (lower(hex(randomblob(32))),'user','admin',unixepoch(),unixepoch()+1800)";
  db.exec(issue);
  db.exec("UPDATE partners SET is_active=0 WHERE id='p'");
  assert.ok(db.prepare("SELECT revoked_at FROM account_recovery_codes").get().revoked_at);
  assert.throws(()=>db.exec(issue),/inactive/);
  db.exec("UPDATE partners SET is_active=1 WHERE id='p';UPDATE auth_credentials SET hash_hex=lower(hex(randomblob(32))) WHERE user_id='user'");
  assert.ok(db.prepare("SELECT activated_at FROM partner_enrolments").get().activated_at);
});
