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
  sqlite.exec("INSERT INTO auth_identities VALUES ('admin','admin',1),('agent','agent',1);" +
    "INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('c','Test','Test','Test','1990-01-01','male','TR','90','5550000000','Test','1');" +
    "INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source) VALUES ('r','IF-TEST','c','TEST',1,30,12345,'waiting_payment',0,'direct');");
  const now = Math.floor(Date.now() / 1000), token = "a".repeat(64);
  sqlite.prepare("INSERT INTO auth_sessions(token_sha256,user_id,issued_at,expires_at) VALUES (?,?,?,?)")
    .run(createHash("sha256").update(token).digest("hex"), "admin", now-1, now+3600);
  const DB = { prepare(sql) {
    let args = [];
    return { bind(...v) { args = v; return this; }, async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; } };
  } };
  const objects = new Map();
  const env = { APP_ENV: "preview", ALLOWED_ORIGINS: "https://preview.test", AUTH_ORIGIN: "https://preview.test",
    ENABLE_PREVIEW_AUTH: "true", ENABLE_PREVIEW_PAYMENTS: "true", ENABLE_PREVIEW_DOWNLOADS: "true", AUTH_RATE_LIMIT_KEY: "c".repeat(64), DB,
    DOCUMENTS: { async put(key, bytes) { objects.set(key, bytes); return { key }; },
      async get(key) { const bytes = objects.get(key); return bytes ? { body: new Response(bytes).body, size: bytes.byteLength } : null; } } };
  const submit = (op, phone = "5550000000", pdf = "%PDF-1.7 test") => {
    const form = new FormData();
    for (const [k,v] of Object.entries({ operationId: op, requestCode: "IF-TEST", whatsappCountryCode: "+90", whatsappNumber: phone })) form.set(k,v);
    form.set("file", new Blob([pdf], { type: "application/pdf" }), "test.pdf");
    return worker.fetch(new Request("https://preview.test/api/tracking/payment-receipt", { method: "POST", headers: { origin: "https://preview.test" }, body: form }), env);
  };
  const decide = (body, cookie = "__Host-if_session=" + token, origin = "https://preview.test") => worker.fetch(
    new Request("https://preview.test/api/admin/requests/r/status", { method: "POST",
      headers: { origin, cookie, "content-type": "application/json" }, body: JSON.stringify(body) }), env);
  const download = cookie => worker.fetch(new Request("https://preview.test/api/admin/requests/r/payment-receipt",
    { headers: cookie ? { cookie } : {} }), env);
  return { sqlite, objects, submit, decide, download };
}
test("receipt adoption, exact replay, decision and reupload are transactional", async t => {
  const f = fixture(t), op = randomUUID();
  assert.equal((await f.submit(op, "5551111111")).status, 404);
  assert.equal((await f.submit(op, "5550000000", "bad")).status, 400);
  assert.equal((await f.submit(op)).status, 200);
  assert.equal((await f.download()).status, 401);
  const download = await f.download("__Host-if_session=" + "a".repeat(64));
  assert.equal(download.status, 200);
  assert.equal(download.headers.get("cache-control"), "private, no-store");
  assert.equal(await download.text(), "%PDF-1.7 test");
  assert.equal((await f.submit(op)).status, 200);
  assert.equal((await f.submit(op, "5550000000", "%PDF-1.7 changed")).status, 409);
  assert.equal(f.objects.size, 1);
  let pay = f.sqlite.prepare("SELECT * FROM payments WHERE request_id='r'").get();
  assert.equal(pay.status, "submitted");
  const decision = { operationId: randomUUID(), paymentId: pay.id, paymentSubmittedAt: pay.submitted_at,
    action: "reject_payment", rejectionReason: "Test rejection" };
  assert.equal((await f.decide(decision, undefined, "https://evil.test")).status, 403);
  assert.equal((await f.decide(decision)).status, 200);
  assert.equal((await f.decide(decision)).status, 200);
  assert.equal((await f.decide({ ...decision, rejectionReason: "Changed" })).status, 409);
  assert.equal((await f.submit(randomUUID())).status, 200);
  pay = f.sqlite.prepare("SELECT * FROM payments WHERE request_id='r'").get();
  assert.equal(pay.status, "submitted");
  assert.equal((await f.decide({ operationId: randomUUID(), paymentId: pay.id, paymentSubmittedAt: pay.submitted_at, action: "confirm_payment" })).status, 200);
  assert.equal(f.sqlite.prepare("SELECT status FROM insurance_requests WHERE id='r'").get().status, "payment_confirmed");
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM payment_receipt_objects").get().n, 2);
});
