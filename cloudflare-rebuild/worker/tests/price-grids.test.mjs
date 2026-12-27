import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { handlePriceGrids } from "../src/price-grids.ts";
import { handlePricingAdmin } from "../src/pricing-admin.ts";

const dir = join(import.meta.dirname, "../migrations");
const migrations = readdirSync(dir).filter(n => n.endsWith(".sql")).sort().map(name => readFileSync(join(dir, name), "utf8"));
const origin = "https://preview.test";
const path = "/api/admin/pricing/partner-grids";
const tokens = { admin: "a".repeat(64), second: "b".repeat(64), agent: "c".repeat(64), partner: "d".repeat(64) };
const hash = token => createHash("sha256").update(token).digest("hex");
const band = (minimum_age, maximum_age, is_active = 1, one_year_price_minor = 101) =>
  ({ minimum_age, maximum_age, one_year_price_minor, two_year_price_minor: 202, is_active });
const submission = (snapshot, rows = [band(0, 120)]) => ({ revision: snapshot.revision, operationId: randomUUID(), rows });
const insertPartner = "INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,is_active) VALUES (?,?,?,'Test',?,'90','5550000000',?)";
const partnerValues = (id, active) => [id, id, id, id + "@example.invalid", active];
const initial = [
  "INSERT INTO auth_identities VALUES ('admin','admin',1),('second','admin',1),('agent','agent',1),('partner','partner',1)",
  "INSERT INTO partner_price_ranges VALUES (10,'p1',0,18,101,202,1),(11,'p1',19,120,101,202,1),(12,'p1',0,120,101,202,0)," +
    "(20,'p2',0,18,101,202,1),(21,'p2',19,120,101,202,1),(22,'p2',0,120,101,202,0)",
];

function client(DB) {
  const env = { APP_ENV: "preview", ENABLE_PREVIEW_AUTH: "true", ENABLE_PREVIEW_ACCOUNTING: "true", AUTH_ORIGIN: origin, DB };
  const request = (query, body, user = "admin", overrides) => new Request(origin + path + query, {
    method: body === undefined ? "GET" : "PUT",
    headers: { origin, cookie: "__Host-if_session=" + tokens[user], "content-type": "application/json", ...overrides },
    body: JSON.stringify(body),
  });
  const get = async (query = "") => {
    const response = await handlePriceGrids(request(query), env);
    assert.equal(response.status, 200);
    return response.body;
  };
  const put = (body, query = "", user = "admin") => handlePriceGrids(request(query, body, user), env);
  return { request, env, get, put };
}

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const source of migrations) sql.exec(source);
  const add = (id, active = 1) => sql.prepare(insertPartner).run(...partnerValues(id, active));
  add("p1"); add("p2", 0);
  for (const q of initial) sql.exec(q);
  const now = Math.floor(Date.now()/1000);
  for (const [id, token] of Object.entries(tokens)) {
    sql.prepare("INSERT INTO auth_sessions VALUES (?,?,?,?,NULL)").run(hash(token), id, now - 5, now + 3600);
  }
  const DB = {
    prepare(text) {
      return {
        text, values: [],
        bind(...values) { this.values = values; return this; },
        async first() { return sql.prepare(text).get(...this.values) ?? null; },
        async all() { return { results: sql.prepare(text).all(...this.values) }; },
      };
    },
    async batch(statements) {
      DB.beforeWrite?.();
      DB.beforeWrite = undefined;
      sql.exec("BEGIN");
      try {
        for (const { text, values } of statements) {
          assert.ok(values.length <= 100 && text.length <= 100000);
          sql.prepare(text).run(...values);
        }
        sql.exec("COMMIT");
        return [];
      } catch (err) { sql.exec("ROLLBACK"); throw err; }
    },
  };
  const count = table => sql.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;
  return { ...client(DB), sql, add, count, DB };
}

test("preview administrator only, exact scope and origin, including inactive partners", async t => {
  const { env, request, get, put } = fixture(t);
  const status = async (req, opts = {}) => (await handlePriceGrids(req, { ...env, ...opts })).status;
  for (const [role, code] of [["unknown", 401], ["partner", 403], ["agent", 403]]) {
    assert.equal(await status(request("", undefined, role)), code);
    assert.equal(await status(request("", {}, role)), code);
  }
  assert.equal(await status(request(""), { APP_ENV: "production" }), 404);
  assert.equal(await status(request(""), { ENABLE_PREVIEW_ACCOUNTING: "false" }), 404);
  assert.equal(await status(request("", {}, "admin", { origin: "https://other.test" })), 403);
  assert.equal(await status(request("?partnerId=missing")), 404);
  for (const query of ["?partnerId=", "?partnerId=p1&partnerId=p2", "?partner=p1", "?partnerId=bad%20id"]) {
    assert.equal(await status(request(query, {})), 400);
  }
  const all = await get();
  assert.equal(all.partnerCount, 2);
  assert.equal(all.activeCount, 1);
  assert.equal(all.rangeCount, 6);
  assert.deepEqual(all.rows, [band(0, 18), band(0, 120, 0), band(19, 120)]);
  const inactive = await get("?partnerId=p2");
  assert.equal(inactive.activeCount, 0);
  assert.equal((await put(submission(all), "?partnerId=p2")).status, 409);
  assert.equal((await put(submission(inactive), "?partnerId=p2")).body.partnerCount, 1);
  assert.equal((await get()).rows, null);
  assert.deepEqual((await get("?partnerId=p1")).rows, all.rows);
});

test("bulk application keeps matching IDs, adds and removes bands and handles activation swaps", async t => {
  const { sql, get, put, count, add } = fixture(t);
  add("p3");
  assert.deepEqual((await get("?partnerId=p3")).rows, []);
  const old = await get();
  assert.equal(old.rows, null);
  const rows = [band(40, 50, 0), band(0, 120, 1, 99999999999), band(0, 18, 0)];
  const save = submission(old, rows);
  const result = await put(save);
  assert.deepEqual(result, { status: 200, body: { success: true, partnerCount: 3 } });
  const after = await get();
  assert.deepEqual(after.rows, [rows[2], rows[1], rows[0]]);
  assert.equal(after.rangeCount, 9);
  const ids = sql.prepare("SELECT id FROM partner_price_ranges WHERE minimum_age=0 AND partner_id<>'p3' ORDER BY id").all();
  assert.deepEqual(ids.map(r => r.id), [10, 12, 20, 22]);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM partner_price_ranges WHERE id IN (11,21)").get().n, 0);
  assert.deepEqual(await put(save), result);
  assert.equal((await put(save, "", "second")).status, 409);
  assert.equal((await put(save, "?partnerId=p1")).status, 409);
  assert.equal((await put({ ...save, rows: [band(1, 50)] })).status, 409);
  assert.equal((await put(submission(old), "", "second")).status, 409);
  assert.equal(count("accounting_operation_idempotency"), 1);
  assert.equal(count("accounting_operations"), 1);
  const entry = sql.prepare("SELECT * FROM accounting_operations").get();
  assert.equal(entry.actor, "admin");
  assert.equal(entry.id, save.operationId);
  assert.deepEqual(JSON.parse(entry.payload_json), { partnerId: null, revision: old.revision, rows: after.rows });
  assert.deepEqual(JSON.parse(entry.result_json), result.body);
});

test("invalid bands, actor/ID injection, duplicates and inclusive overlaps fail before any write", async t => {
  const { get, put, count } = fixture(t);
  const snapshot = await get(), valid = submission(snapshot);
  const row = band(0, 120);
  for (const rows of [[], null, [null], [band(5, 4)], [band(-1, 5)], [band(1, 121)], [band(1.5, 2)],
    [band(0, 20), band(15, 18, 0), band(20, 80)], [row, band(0, 120, 0)], [band(1, 4, 0), band(1, 4, 0)],
    [band(1, 4, true)], [band(1, 4, 1, 0)], [band(1, 4, 1, 100000000000)], [band(1, 4, 1, "12")],
    [{ ...row, two_year_price_minor: 1.2 }], [{ ...row, id: 12 }], [{ ...row, partner_id: "p1" }]]) {
    assert.equal((await put({ ...valid, rows })).status, 400);
  }
  for (const bad of [{ actor: "second" }, { revision: "bad" }, { operationId: "test" }, { extra: "a".repeat(65536) }]) {
    assert.equal((await put({ ...valid, ...bad })).status, 400);
  }
  assert.equal(count("accounting_operations"), 0);
  assert.deepEqual(await get(), snapshot);
});

test("individual row changes invalidate only affected snapshots and previously issued row versions", async t => {
  const { env, get, put } = fixture(t);
  const all = await get(), p1 = await get("?partnerId=p1"), p2 = await get("?partnerId=p2");
  const headers = { origin, cookie: "__Host-if_session=" + tokens.admin, "content-type": "application/json" };
  const individual = (body) => handlePricingAdmin(new Request(origin + "/api/admin/pricing/partner-prices", {
    method: body ? "PATCH" : "GET", headers, body: JSON.stringify(body),
  }), env);
  const entries = (await individual()).body.rows;
  const edit = id => ({
    operationId: randomUUID(), id, version: entries.find(r => r.id === id).version,
    fields: { partner_id: id === 10 ? "p1" : "p2", ...band(0, 18, 1, 102) },
  });
  assert.equal((await individual(edit(10))).status, 200);
  assert.equal((await put(submission(all))).status, 409);
  assert.equal((await put(submission(p1), "?partnerId=p1")).status, 409);
  assert.equal((await put(submission(p2, [band(0, 18, 1, 333)]), "?partnerId=p2")).status, 200);
  assert.equal((await individual(edit(20))).status, 409);
});

test("the transaction catches membership, status and rate changes after the optimistic read", async t => {
  const { DB, sql, add, get, put, count } = fixture(t);
  for (const intervene of [
    () => add("p3"),
    () => sql.exec("UPDATE partners SET is_active=1 WHERE id='p2'"),
    () => sql.exec("UPDATE partner_price_ranges SET one_year_price_minor=555 WHERE id=10"),
    () => sql.exec("DELETE FROM partners WHERE id='p3'"),
  ]) {
    const snapshot = await get();
    DB.beforeWrite = intervene;
    const reply = await put(submission(snapshot));
    assert.equal(reply.status, 409);
    assert.equal(reply.body.error, "stale_revision");
    assert.equal(count("partner_price_ranges"), 6);
    assert.equal(count("accounting_operations"), 0);
    assert.equal(count("accounting_operation_idempotency"), 0);
  }
  assert.equal(sql.prepare("SELECT one_year_price_minor FROM partner_price_ranges WHERE id=10").get().one_year_price_minor, 555);
});

test("two competing administrators cannot overwrite each other and duplicate requests replay", async t => {
  const { get, put, count } = fixture(t);
  const first = await get();
  const replies = await Promise.all([put(submission(first)), put(submission(first, [band(5, 12)]), "", "second")]);
  assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
  const save = submission(await get(), [band(2, 77)]);
  for (const res of await Promise.all([put(save), put(save)])) assert.equal(res.status, 200);
  assert.equal(count("accounting_operations"), 2);
});

test("a late constraint failure rolls back every partner and audit entry", async t => {
  const { get, put, count, sql } = fixture(t);
  const before = await get();
  sql.exec("CREATE TRIGGER reject_second BEFORE INSERT ON partner_price_ranges WHEN NEW.partner_id='p2' " +
    "BEGIN SELECT RAISE(ABORT,'simulated failure'); END;");
  assert.equal((await put(submission(before))).status, 503);
  assert.deepEqual(await get(), before);
  assert.equal(count("accounting_operations"), 0);
  assert.equal(count("accounting_operation_idempotency"), 0);
});

test("200 unique ranges use a bounded number of bindings, 201 are rejected", async t => {
  const { get, put } = fixture(t);
  const rows = Array.from({ length: 201 }, (_, n) => band(Math.floor(n/100), 20 + n%100, 0));
  const before = await get();
  assert.equal((await put(submission(before, rows))).status, 400);
  rows.pop();
  assert.equal((await put(submission(before, rows))).status, 200);
  assert.deepEqual((await get()).rows, rows);
});
