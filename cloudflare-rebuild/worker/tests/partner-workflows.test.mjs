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
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) sqlite.exec(readFileSync(join(dir, name), "utf8"));
  sqlite.exec("INSERT INTO auth_identities VALUES ('u1','partner',1),('u2','partner',1);" +
    "INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id) VALUES " +
    "('p1','P1','Test','Test','p1@example.invalid','90','5550000000','u1'),('p2','P2','Test','Test','p2@example.invalid','90','5550000000','u2');" +
    "INSERT INTO provinces(id,name) VALUES (1,'P'); INSERT INTO districts(id,province_id,name) VALUES (1,1,'D');" +
    "INSERT INTO neighborhoods(id,district_id,name) VALUES (1,1,'N');" +
    "INSERT INTO partner_price_ranges(partner_id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor) VALUES ('p1',0,120,11111,22222),('p2',0,120,33333,44444);" +
    "INSERT INTO insurance_price_ranges(minimum_age,maximum_age,one_year_price_minor,two_year_price_minor) VALUES (0,120,55555,66666)");
  const now = Math.floor(Date.now()/1000), cookies = {};
  for (const [i, user] of ["u1","u2"].entries()) {
    const token = String(i+1).repeat(64);
    cookies[user] = "__Host-if_session=" + token;
    sqlite.prepare("INSERT INTO auth_sessions(token_sha256,user_id,issued_at,expires_at) VALUES (?,?,?,?)")
      .run(createHash("sha256").update(token).digest("hex"), user, now-1, now+3600);
  }
  const DB = { prepare(sql) {
    let args = [];
    return { sql, get args() { return args; }, bind(...v) { args=v; return this; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; } };
  }, async batch(statements) {
    sqlite.exec("BEGIN");
    try { for (const s of statements) sqlite.prepare(s.sql).run(...s.args); sqlite.exec("COMMIT"); }
    catch (e) { sqlite.exec("ROLLBACK"); throw e; }
    return [];
  } };
  const objects = new Map(), env = { APP_ENV:"preview", ALLOWED_ORIGINS:"https://preview.test", AUTH_ORIGIN:"https://preview.test",
    ENABLE_PREVIEW_AUTH:"true", ENABLE_PREVIEW_STAFF:"true", ENABLE_PREVIEW_REQUESTS:"true", AUTH_RATE_LIMIT_KEY:"c".repeat(64), DB,
    DOCUMENTS: { async put(key, bytes) { objects.set(key,bytes); return { key }; } } };
  const call = (path, user, method="GET", body, headers={}) => worker.fetch(new Request("https://preview.test"+path, {
    method, headers: { origin:"https://preview.test", ...(user ? { cookie:cookies[user] } : {}), ...headers },
    ...(body === undefined ? {} : { body }) }), env);
  const json = (path,user,method,body) => call(path,user,method,JSON.stringify(body),{"content-type":"application/json"});
  const upload = user => call("/api/partner/requests/upload?type=passport",user,"POST","%PDF-1.7 test",{"content-type":"application/pdf","x-file-name":"test.pdf"});
  const payload = { firstName:"Test",lastName:"Synthetic",fatherName:"Test",birthDate:"1990-01-01",gender:"male",nationality:"TR",
    whatsappCountryCode:"+90",whatsappNumber:"5550000000",passportNumber:"SYNTHETIC",duration:1,hasKimlik:false,insuranceStartDate:"2099-01-01",
    address:{provinceId:1,districtId:1,neighborhoodId:1,street:"Test",buildingNumber:"1"} };
  return { sqlite, json, call, upload, payload };
}
test("partner drafts use version checks and prices are scoped", async t => {
  const f=fixture(t);
  assert.equal((await f.json("/api/partner/draft","u1","PUT",{version:0,payload:{name:"Test"}})).status,200);
  assert.equal((await f.json("/api/partner/draft","u1","PUT",{version:0,payload:{name:"Stale"}})).status,409);
  assert.equal((await (await f.call("/api/partner/draft","u2")).json()).draft,null);
  assert.equal((await f.json("/api/partner/draft","u1","PUT",{version:1,payload:{name:"Updated"}})).status,200);
  const quote=await f.json("/api/partner/insurance/price","u1","POST",{birthDate:"1990-01-01",duration:1});
  assert.equal((await quote.json()).price,111.11);
});
test("partner submissions bind uploaded documents, price, actor and replay", async t => {
  const f=fixture(t), upload=await f.upload("u1");
  assert.equal(upload.status,200);
  const token=(await upload.json()).uploadToken;
  const documents=[{documentType:"passport",uploadToken:token}];
  const body={submissionId:randomUUID(),payload:f.payload,documents};
  assert.equal((await f.json("/api/partner/requests","u2", "POST",body)).status,409);
  assert.equal((await f.json("/api/requests",null,"POST",body)).status,409);
  const created=await f.json("/api/partner/requests","u1","POST",body);
  assert.equal(created.status,201);
  const result=await created.json();
  assert.equal(result.calculatedPrice,111.11);
  assert.equal((await f.json("/api/partner/requests","u1","POST",body)).status,200);
  assert.equal((await f.json("/api/partner/requests","u1","POST",{...body,payload:{...f.payload,firstName:"Changed"}})).status,409);
  assert.equal((await f.call("/api/partner/requests/"+result.requestId,"u2")).status,404);
  assert.equal((await f.call("/api/partner/requests/"+result.requestId,"u1")).status,200);
});
