import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { queuePaymentReminders } from "../src/notifications.ts";

test("payment reminders are opt-in, delayed, allowlisted and deduplicated",async t=>{
  const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
  const dir=join(import.meta.dirname,"../migrations");
  for(const name of readdirSync(dir).filter(n=>n.endsWith(".sql")).sort())sql.exec(readFileSync(join(dir,name),"utf8"));
  sql.exec("INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('c','Test','Test','Test','1990-01-01','male','TR','90','5550000000','Test','1');");
  const now=Math.floor(Date.now()/1000);
  const insert=sql.prepare("INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source,created_at) VALUES (?,?, 'c','TEST',1,30,12345,'waiting_payment',0,'direct',strftime('%Y-%m-%dT%H:%M:%fZ',?,'unixepoch'))");
  insert.run("old","IF-OLD",now-1800);insert.run("new","IF-NEW",now-60);
  const DB={prepare(query){let args=[];return {query,get args(){return args;},bind(...v){args=v;return this;},
    async all(){return {results:sql.prepare(query).all(...args)};},async first(){return sql.prepare(query).get(...args)??null;}};},
    async batch(stmts){for(const s of stmts)sql.prepare(s.query).run(...s.args);return[];}};
  const env={APP_ENV:"preview",DB,ENABLE_PREVIEW_DELIVERY:"true",ENABLE_PREVIEW_REMINDERS:"true",
    PREVIEW_REMINDERS_SINCE:String(now-3600),PREVIEW_ALLOWED_RECIPIENTS:"905550000000"};
  const count=()=>sql.prepare("SELECT count(*) AS n FROM notification_outbox").get().n;
  await queuePaymentReminders({...env,ENABLE_PREVIEW_DELIVERY:"false"},now*1000);assert.equal(count(),0);
  await queuePaymentReminders({...env,PREVIEW_ALLOWED_RECIPIENTS:"905551111111"},now*1000);assert.equal(count(),0);
  await queuePaymentReminders(env,now*1000);assert.equal(count(),1);
  await queuePaymentReminders(env,now*1000);assert.equal(count(),1);
  assert.equal(sql.prepare("SELECT request_id FROM notification_outbox").get().request_id,"old");
});
