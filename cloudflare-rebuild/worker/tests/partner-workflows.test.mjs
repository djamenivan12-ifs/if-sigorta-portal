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
  sqlite.exec("INSERT INTO auth_identities VALUES ('u1','partner',1),('u2','partner',1),('admin','admin',1);" +
    "INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id) VALUES " +
    "('p1','P1','Test','Test','p1@example.invalid','90','5550000000','u1'),('p2','P2','Test','Test','p2@example.invalid','90','5550000000','u2');" +
    "INSERT INTO provinces(id,name) VALUES (1,'P'); INSERT INTO districts(id,province_id,name) VALUES (1,1,'D');" +
    "INSERT INTO neighborhoods(id,district_id,name) VALUES (1,1,'N');" +
    "INSERT INTO partner_price_ranges(partner_id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor) VALUES ('p1',0,120,11111,22222),('p2',0,120,33333,44444);" +
    "INSERT INTO insurance_price_ranges(minimum_age,maximum_age,one_year_price_minor,two_year_price_minor) VALUES (0,120,55555,66666)");
  const now = Math.floor(Date.now()/1000), cookies = {};
  for (const [i, user] of ["u1","u2","admin"].entries()) {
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
    ENABLE_PREVIEW_PAYMENTS:"true", ENABLE_PREVIEW_DOWNLOADS:"true",
    DOCUMENTS: { async put(key, bytes) { objects.set(key,bytes); return { key }; },
      async get(key) {
        const bytes = objects.get(key);
        return bytes ? { body: new Response(bytes).body, size: bytes.byteLength } : null;
      } } };
  const call = (path, user, method="GET", body, headers={}) => worker.fetch(new Request("https://preview.test"+path, {
    method, headers: { origin:"https://preview.test", ...(user ? { cookie:cookies[user] } : {}), ...headers },
    ...(body === undefined ? {} : { body }) }), env);
  const json = (path,user,method,body) => call(path,user,method,JSON.stringify(body),{"content-type":"application/json"});
  const upload = user => call("/api/partner/requests/upload?type=passport",user,"POST","%PDF-1.7 test",{"content-type":"application/pdf","x-file-name":"test.pdf"});
  const payload = { firstName:"Test",lastName:"Synthetic",fatherName:"Test",birthDate:"1990-01-01",gender:"male",nationality:"TR",
    whatsappCountryCode:"+90",whatsappNumber:"5550000000",passportNumber:"SYNTHETIC",duration:1,hasKimlik:false,insuranceStartDate:"2099-01-01",
    address:{provinceId:1,districtId:1,neighborhoodId:1,street:"Test",buildingNumber:"1"} };
  return { sqlite, json, call, upload, payload, bucket: env.DOCUMENTS };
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

test("partner rate sheet lists only active personal bands in order without internal prices or IDs", async t => {
  const f = fixture(t), path = "/api/partner/prices";
  f.sqlite.exec("UPDATE partner_price_ranges SET minimum_age=30 WHERE partner_id='p1';" +
    "INSERT INTO partner_price_ranges(partner_id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor,is_active) " +
    "VALUES ('p1',0,29,7777,8888,1),('p1',0,10,999,999,0)");
  assert.equal((await f.call(path)).status, 401);
  assert.equal((await f.call(path, "admin")).status, 403);
  const response = await f.call(path + "?partnerId=p2", "u1");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual((await response.json()).prices, [
    { minimum_age: 0, maximum_age: 29, one_year_price_minor: 7777, two_year_price_minor: 8888 },
    { minimum_age: 30, maximum_age: 120, one_year_price_minor: 11111, two_year_price_minor: 22222 }
  ]);
  f.sqlite.exec("UPDATE partners SET is_active=0 WHERE id='p1'");
  assert.equal((await f.call(path, "u1")).status, 401);
});

async function createPartnerRequest(f, duration) {
  const { uploadToken } = await (await f.upload("u1")).json();
  const response = await f.json("/api/partner/requests", "u1", "POST", {
    submissionId: randomUUID(), payload: { ...f.payload, duration }, documents: [{ documentType:"passport", uploadToken }]
  });
  assert.equal(response.status, 201);
  const { requestId } = await response.json();
  return { requestId, partner: "/api/partner/requests/" + requestId, admin: "/api/admin/requests/" + requestId };
}

test("partner submits a receipt, resubmits after rejection and receives both private PDFs only after publication", async t => {
  const f = fixture(t);
  f.sqlite.exec("INSERT INTO insurance_companies(id,name) VALUES ('co','Synthetic');" +
    "INSERT INTO insurance_cost_rates(id,insurance_company_id,min_age,max_age,duration_years,real_cost_minor,effective_from) " +
    "VALUES ('rate','co',0,120,2,10000,'2020-01-01')");
  const { partner, admin } = await createPartnerRequest(f, 2);
  const detail = async () => (await f.call(partner, "u1")).json();
  const submit = (user, operationId, text = "%PDF-1.7 receipt") => {
    const form = new FormData();
    form.set("operationId", operationId);
    form.set("file", new Blob([text], { type: "application/pdf" }), "receipt.pdf");
    return f.call(partner + "/payment", user, "POST", form);
  };
  const decision = (payment, action) => f.json(admin + "/status", "admin", "POST", {
    operationId: randomUUID(), paymentId: payment.id, paymentSubmittedAt: payment.submitted_at, action,
    rejectionReason: action === "reject_payment" ? "Unreadable" : ""
  });
  const op = randomUUID();
  assert.equal((await submit("u2", op)).status, 404);
  assert.equal((await submit("admin", op)).status, 403);
  assert.equal((await submit("u1", op)).status, 200);
  assert.equal((await submit("u1", op)).status, 200);
  assert.equal((await submit("u1", op, "%PDF-1.7 changed")).status, 409);
  assert.equal((await f.call(partner + "/payment-receipt", "u2")).status, 404);
  assert.equal(await (await f.call(partner + "/payment-receipt", "u1")).text(), "%PDF-1.7 receipt");
  const first = await detail();
  assert.equal(first.request.status, "payment_review");
  assert.equal((await decision(first.payment, "reject_payment")).status, 200);
  const rejected = await detail();
  assert.equal(rejected.request.status, "payment_rejected");
  assert.equal(rejected.payment.rejection_reason, "Unreadable");
  assert.equal((await submit("u1", randomUUID(), "%PDF-1.7 corrected")).status, 200);
  assert.equal((await decision((await detail()).payment, "confirm_payment")).status, 200);
  assert.equal((await f.json(admin + "/status", "admin", "POST", { action:"start_policy", insuranceCompanyId:"co" })).status, 200);
  const issue = async year => {
    const form = new FormData();
    form.set("operationId", randomUUID());
    form.set("policyStartDate", "2099-01-01"); form.set("policyEndDate", "2101-01-01");
    form.set("year" + year, new Blob(["%PDF-1.7 policy " + year], { type: "application/pdf" }), "policy.pdf");
    assert.equal((await f.call(admin + "/policy", "admin", "POST", form)).status, 200);
  };
  await issue(1);
  const pending = (await (await f.call(admin, "admin")).json()).policies[0];
  assert.deepEqual((await detail()).policies, []);
  const download = (user, policy) => f.call(partner + "/policies/" + policy.id, user);
  assert.equal((await download("u1", pending)).status, 404);
  await issue(2);
  const published = await detail();
  assert.equal(published.request.status, "policy_available");
  assert.deepEqual(published.policies.map(p => p.policy_year), [1, 2]);
  for (const policy of published.policies) {
    assert.deepEqual(Object.keys(policy).sort(), ["available", "id", "policy_year"]);
    assert.equal(policy.available, true);
    assert.equal((await download(null, policy)).status, 401);
    assert.equal((await download("u2", policy)).status, 404);
    assert.equal((await download("admin", policy)).status, 403);
    const response = await download("u1", policy);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(await response.text(), "%PDF-1.7 policy " + policy.policy_year);
  }
  f.sqlite.exec("UPDATE insurance_policies SET storage_path='' WHERE policy_year=1");
  assert.equal((await detail()).policies[0].available, false);
  assert.equal((await download("u1", pending)).status, 404);
  f.sqlite.exec("UPDATE partners SET is_active=0 WHERE id='p1'");
  assert.equal((await download("u1", pending)).status, 401);
});

test("a one-year request never exposes an extra second-year document", async t => {
  const f = fixture(t), { partner, requestId } = await createPartnerRequest(f, 1);
  const key = f.sqlite.prepare("SELECT storage_key FROM uploaded_documents WHERE request_id=?").get(requestId).storage_key;
  f.sqlite.prepare("INSERT INTO insurance_policies(id,request_id,policy_year,storage_path) VALUES ('unexpected',?,2,?)").run(requestId, key);
  f.sqlite.prepare("UPDATE insurance_requests SET status='policy_available' WHERE id=?").run(requestId);
  assert.deepEqual((await (await f.call(partner, "u1")).json()).policies, []);
  assert.equal((await f.call(partner + "/policies/unexpected", "u1")).status, 404);
});

test("receipt adoption fails if a partner changes account while the upload is in progress", async t => {
  const f = fixture(t), { partner, requestId } = await createPartnerRequest(f, 1);
  const put = f.bucket.put;
  f.bucket.put = async (key, bytes) => {
    const result = await put(key, bytes);
    f.sqlite.exec("INSERT INTO auth_identities VALUES ('u3','partner',1); UPDATE partners SET auth_user_id='u3' WHERE id='p1'");
    return result;
  };
  const form = new FormData();
  form.set("operationId", randomUUID());
  form.set("file", new Blob(["%PDF-1.7 synthetic receipt"], { type: "application/pdf" }), "receipt.pdf");
  const response = await f.call(partner + "/payment", "u1", "POST", form);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "payment_state_changed");
  assert.equal(f.sqlite.prepare("SELECT state FROM payment_receipt_objects WHERE request_id=?").get(requestId).state, "staged");
  assert.equal(f.sqlite.prepare("SELECT status FROM insurance_requests WHERE id=?").get(requestId).status, "waiting_payment");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM payments WHERE request_id=?").get(requestId).n, 0);
});
