import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import worker from "../src/index.ts";

function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) sqlite.exec(readFileSync(join(dir, name), "utf8"));
  sqlite.exec("INSERT INTO provinces(id,name) VALUES (1,'Province'),(2,'Other')");
  sqlite.exec("INSERT INTO districts(id,province_id,name) VALUES (10,1,'District')");
  sqlite.exec("INSERT INTO neighborhoods(id,district_id,name) VALUES (100,10,'Neighborhood')");
  sqlite.exec("INSERT INTO insurance_price_ranges(id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor) VALUES (1,0,120,12345,23456)");
  const DB = { prepare(sql) {
    let args = [];
    return { sql, get args() { return args; }, bind(...v) { args = v; return this; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; } };
  }, async batch(statements) {
    sqlite.exec("BEGIN");
    try { for (const statement of statements) sqlite.prepare(statement.sql).run(...statement.args); sqlite.exec("COMMIT"); }
    catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    return [];
  } };
  const objects = new Map();
  const DOCUMENTS = { async put(key, bytes, options) {
    assert.equal(options.onlyIf.get("if-none-match"), "*");
    assert.match(options.sha256, /^[0-9a-f]{64}$/);
    assert.equal(options.httpMetadata.cacheControl, "private, no-store");
    if (objects.has(key)) return null;
    objects.set(key, bytes); return { key };
  } };
  const env = { APP_ENV: "preview", ALLOWED_ORIGINS: "", ENABLE_PREVIEW_REQUESTS: "true",
    ENABLE_PREVIEW_TRACKING: "true", AUTH_RATE_LIMIT_KEY: "c".repeat(64), DB, DOCUMENTS };
  const fetch = (path, init, override = {}) => worker.fetch(new Request("https://worker.test" + path, init), { ...env, ...override });
  const upload = (type = "passport", data = new TextEncoder().encode("%PDF-1.7 synthetic")) => fetch("/api/requests/upload?type=" + type, {
    method: "POST", headers: { "content-type": "application/pdf", "x-file-name": "test.pdf" }, body: data,
  });
  const payload = { firstName: "Example", lastName: "Test", fatherName: "Parent", birthDate: "1990-01-01",
    gender: "male", nationality: "TR", whatsappCountryCode: "+90", whatsappNumber: "5550000000",
    address: { provinceId: "1", districtId: "10", neighborhoodId: "100", street: "Street", buildingNumber: "1" },
    hasKimlik: false, insuranceStartDate: "2099-01-01", passportNumber: "TEST123", duration: 1 };
  const submit = (token, changes = {}) => fetch("/api/requests", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ payload: { ...payload, ...changes }, documents: [{ documentType: "passport", uploadToken: token }] }) });
  return { sqlite, objects, fetch, upload, submit };
}

test("private upload and atomic request creation use server prices and can be tracked", async t => {
  const f = fixture(t);
  const uploaded = await f.upload();
  assert.equal(uploaded.status, 200);
  const { uploadToken } = await uploaded.json();
  assert.match(uploadToken, /^[0-9a-f]{64}$/);
  assert.equal(f.objects.size, 1);
  const created = await f.submit(uploadToken, { calculatedPrice: 0 });
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal(body.calculatedPrice, 123.45);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM uploaded_documents").get().n, 1);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM request_activity").get().n, 1);
  const tracked = await f.fetch("/api/tracking", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ requestCode: body.requestCode, whatsappCountryCode: "+90", whatsappNumber: "5550000000" }) });
  assert.equal(tracked.status, 200);
  const replay = await f.submit(uploadToken);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).requestCode, body.requestCode);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM insurance_requests").get().n, 1);
  const conflict = await f.submit(uploadToken, { whatsappNumber: "5551111111" });
  assert.equal(conflict.status, 409);
});

test("invalid or reused upload tokens and invalid address roll back all writes", async t => {
  const f = fixture(t);
  assert.equal((await f.submit("a".repeat(64))).status, 409);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM clients").get().n, 0);
  const { uploadToken } = await (await f.upload()).json();
  const wrong = await f.submit(uploadToken, { address: { provinceId: "2", districtId: "10", neighborhoodId: "100", street: "Street", buildingNumber: "1" } });
  assert.equal(wrong.status, 409);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM clients").get().n, 0);
  assert.equal((await f.submit(uploadToken)).status, 201);
  assert.equal((await f.submit(uploadToken, { passportNumber: "OTHER" })).status, 409);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM insurance_requests").get().n, 1);
});

test("uploads reject mismatched signatures and requests remain preview-only", async t => {
  const f = fixture(t);
  assert.equal((await f.upload("passport", new Uint8Array([1, 2, 3]))).status, 400);
  assert.equal((await f.upload("unknown")).status, 400);
  assert.equal(f.objects.size, 0);
  assert.equal((await f.fetch("/api/requests", { method: "POST" }, { APP_ENV: "production" })).status, 404);
  assert.equal((await f.fetch("/api/requests", { method: "GET" })).status, 405);
});

test("Kimlik requires both sides and passport", async t => {
  const f = fixture(t);
  const { uploadToken } = await (await f.upload()).json();
  const result = await f.submit(uploadToken, { hasKimlik: true, kimlikNumber: "12345678901", kimlikExpirationDate: "2099-01-01" });
  assert.equal(result.status, 400);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM insurance_requests").get().n, 0);
});
