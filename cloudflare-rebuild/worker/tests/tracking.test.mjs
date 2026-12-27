import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import worker from "../src/index.ts";

const env = { APP_ENV: "preview", ALLOWED_ORIGINS: "", ENABLE_PREVIEW_TRACKING: "true", AUTH_RATE_LIMIT_KEY: "b".repeat(64) };
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const file of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, file), "utf8"));
  db.exec("INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('client','Test','Example','Parent','1990-01-01','male','TR','90','5550000000','Street','1')");
  db.exec("INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number) VALUES ('partner','P','Example','Manager','partner@example.invalid','90','5550000000')");
  const insert = db.prepare("INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source,partner_id) VALUES (?,?,'client','TEST',2,36,12345,'policy_available',0,?,?)");
  insert.run("direct", "IF-2026-ABCDEF12", "direct", null);
  insert.run("other", "IF-2026-ABCDEF13", "partner", "partner");
  db.exec("INSERT INTO payments(id,request_id,payment_method,expected_amount_minor,status) VALUES ('pay','direct','card',12345,'confirmed')");
  db.exec("INSERT INTO insurance_policies(id,request_id,policy_year,policy_number,storage_path) VALUES ('policy','direct',1,'P1','documents/v1/10000000-2000-3000-4000-500000000000')");
  const DB = { prepare(sql) {
    let args = [];
    return { bind(...v) { args = v; return this; }, async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; } };
  }};
  const post = (body, overrides = {}) => worker.fetch(new Request("https://worker.test/api/tracking", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), { ...env, DB, ...overrides });
  return { db, post };
}
const input = { requestCode: " if-2026-abcdef12 ", whatsappCountryCode: "+90", whatsappNumber: "555 000 0000" };

test("direct tracking returns the source response shape without storage paths or document contents", async t => {
  const f = fixture(t);
  const response = await f.post(input);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.request.calculatedPrice, 123.45);
  assert.deepEqual(body.client, { firstName: "Example", lastName: "Test" });
  assert.equal(body.payment.status, "confirmed");
  assert.equal(body.policy.available, false);
  assert.equal(body.policies[0].available, true);
  assert.equal(body.policies[1].available, false);
  assert.doesNotMatch(JSON.stringify(body), /documents\/v1|storage_path|TEST/);
});
test("issued metadata can be tracked while the historical PDF is deferred", async t => {
  const f = fixture(t);
  f.db.exec("UPDATE insurance_policies SET storage_path='legacy/private.pdf'");
  const body = await (await f.post(input)).json();
  assert.equal(body.policies[0].available, false);
  assert.equal(body.policies[0].temporarilyUnavailable, true);
  assert.equal(body.policies[0].policyNumber, "P1");
  assert.equal(body.policy.available, false);
  assert.doesNotMatch(JSON.stringify(body), /legacy|private.pdf|storage_path/);
});
test("unpublished PDFs and policy metadata are never advertised during tracking", async t => {
  const f = fixture(t);
  f.db.exec("UPDATE insurance_requests SET status='policy_preparation' WHERE id='direct'");
  const body = await (await f.post(input)).json();
  assert.equal(body.policies[0].available, false);
  assert.equal(body.policies[0].temporarilyUnavailable, false);
  assert.equal(body.policies[0].policyNumber, null);
  assert.doesNotMatch(JSON.stringify(body), /P1|storage_path/);
});
test("wrong phone, unknown code and partner dossiers have identical responses", async t => {
  const f = fixture(t);
  for (const candidate of [
    { ...input, whatsappNumber: "5551111111" },
    { ...input, requestCode: "IF-2026-UNKNOWN" },
    { ...input, requestCode: "IF-2026-ABCDEF13" },
  ]) {
    const response = await f.post(candidate);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "not_found" });
  }
});
test("tracking is preview gated, validates input and limits repeated requests", async t => {
  const f = fixture(t);
  assert.equal((await f.post(input, { APP_ENV: "production" })).status, 404);
  assert.equal((await f.post(input, { AUTH_RATE_LIMIT_KEY: "" })).status, 503);
  assert.equal((await f.post({ ...input, whatsappNumber: null })).status, 400);
  for (let i = 0; i < 10; i++) assert.equal((await f.post(input)).status, 200);
  const blocked = await f.post(input);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
});
