import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { setImmediate } from "node:timers/promises";
import worker from "../src/index.ts";

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) sql.exec(readFileSync(join(dir, name), "utf8"));
  const sessions = { admin: "a".repeat(64), agent: "b".repeat(64), partner: "c".repeat(64) };
  for (const [role, token] of Object.entries(sessions)) {
    sql.prepare("INSERT INTO auth_identities VALUES (?,?,1)").run(role, role);
    sql.prepare("INSERT INTO auth_credentials VALUES (?,?,'scrypt-v1',?,?)").run(role, role + "@example.test", "0".repeat(32), "1".repeat(64));
    sql.prepare("INSERT INTO auth_sessions VALUES (?,?,unixepoch()-1,unixepoch()+3600,NULL)").run(createHash("sha256").update(token).digest("hex"), role);
  }
  const DB = {
    prepare(query) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async first() { return sql.prepare(query).get(...args) ?? null; },
        async all() { return { results: sql.prepare(query).all(...args) }; },
      };
    },
    async batch(statements) { return Promise.all(statements.map(statement => statement.all())); },
  };
  const env = { APP_ENV: "preview", ENABLE_PREVIEW_AUTH: "true", ENABLE_PREVIEW_STAFF: "true",
    ENABLE_PREVIEW_ACCOUNTING: "true", ALLOWED_ORIGINS: "https://preview.test", AUTH_ORIGIN: "https://preview.test", DB };
  const call = (role = "admin", overrides = {}, method = "GET", origin = env.AUTH_ORIGIN) =>
    worker.fetch(new Request(env.AUTH_ORIGIN + "/api/admin/setup-status", {
      method, headers: { origin, ...(role && { cookie: "__Host-if_session=" + sessions[role] }) },
    }), { ...env, ...overrides });
  return { call, sql, DB };
}

test("setup checks are preview-only, authenticated, admin-only and read-only", async t => {
  const { call, DB, sql } = fixture(t);
  let calls = 0;
  DB.batch = async () => { calls++; throw new Error("private SQL error"); };
  assert.equal((await call(null)).status, 401);
  for (const role of ["agent", "partner"]) assert.equal((await call(role)).status, 403);
  for (const flag of [{ APP_ENV: "production" }, { ENABLE_PREVIEW_AUTH: "false" }, { ENABLE_PREVIEW_STAFF: "false" }]) {
    assert.equal((await call("admin", flag)).status, 404);
  }
  assert.equal((await call("admin", {}, "POST")).status, 405);
  assert.equal((await call("admin", {}, "GET", "https://other.test")).status, 403);
  assert.equal((await call("admin", { DB: undefined })).status, 503);
  assert.equal(calls, 0);
  const failure = await call();
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { success: false, error: "service_unavailable" });
  sql.exec("UPDATE auth_identities SET is_active=0 WHERE id='admin'");
  assert.equal((await call()).status, 401);
  assert.equal(calls, 1);
});

test("an empty setup has no prices, insurer coverage, saved settings or active delivery", async t => {
  const { call, sql } = fixture(t);
  sql.exec(`INSERT INTO service_settings(kind,value_json,version,updated_by) VALUES
    ('bank','{"beneficiary":"Test","bankName":"Bank"}',1,'admin'),
    ('contact','{"whatsappCountryCode":"90","whatsappNumber":"invalid"}',1,'admin');
    UPDATE auth_identities SET is_active=0 WHERE id='agent';
    INSERT INTO auth_identities VALUES ('no-login','agent',1);`);
  const response = await call();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const status = await response.json();
  assert.match(status.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(status, {
    success: true, asOf: status.asOf, settings: { bank: false, whatsapp: false },
    accounts: { admins: 1, agents: 0 }, publicPrices: { count: 0, covered: [] },
    partners: { active: 0, withoutAccount: 0, withoutPrices: 0 },
    insurers: { active: 0, year1: { covered: [], missing: [] }, year2: { covered: [], missing: [] } },
    deliveryEnabled: false,
  });
});

test("read-only setup combines active client and partner ages, and checks insurer costs per duration as of Istanbul today", async t => {
  const { call, sql } = fixture(t);
  sql.exec(`
    INSERT INTO service_settings(kind,value_json,version,updated_by) VALUES
      ('bank','{"beneficiary":"Private name","bankName":"Example","iban":"GB82WEST12345698765432"}',1,'admin'),
      ('contact','{"whatsappCountryCode":"90","whatsappNumber":"5555566666"}',1,'admin');
    INSERT INTO insurance_price_ranges(id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor,is_active) VALUES
      (1,0,4,1200,1800,1),(2,5,8,1500,2800,1),(3,20,25,1200,2200,1),(4,9,19,1400,2400,0),(5,121,130,1200,2000,1);
    INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id,is_active) VALUES
      ('a','A','Private company','Test','a@example.test','90','555550001','partner',1),
      ('b','B','Private company','Test','b@example.test','90','555550002',NULL,1),
      ('c','C','Private company','Test','c@example.test','90','555550003',NULL,0);
    INSERT INTO partner_price_ranges(partner_id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor,is_active) VALUES
      ('a',7,11,1200,1800,1),('a',120,120,1600,2400,1),('b',12,19,1700,2700,0),('c',26,119,1200,1800,1);
    INSERT INTO insurance_companies(id,name,is_active) VALUES ('first','Private',1),('second','Example',1),('closed','Closed',0);
    INSERT INTO insurance_cost_rates(id,insurance_company_id,min_age,max_age,duration_years,real_cost_minor,effective_from,is_active) VALUES
      ('c1','first',0,4,1,1150,'2020-01-01',1),('c2','second',0,9,1,1140,date('now','+3 hours'),1),
      ('c3','first',21,24,1,1200,'2020-01-01',1),('c4','first',0,999,2,1750,'2020-01-01',1),
      ('c5','first',10,120,1,1140,date('now','+3 hours','+1 day'),1),
      ('c6','closed',0,120,1,1150,'2020-01-01',1),('c7','second',0,120,1,1140,'2020-01-01',0);
    PRAGMA query_only = ON;
  `);
  const response = await call("admin", { ENABLE_PREVIEW_DELIVERY: "true", WHATSAPP_ACCESS_TOKEN: "private-token" });
  assert.equal(response.status, 200);
  const status = await response.json();
  assert.deepEqual(status, {
    success: true, asOf: sql.prepare("SELECT date('now','+3 hours') AS day").get().day,
    settings: { bank: true, whatsapp: true }, accounts: { admins: 1, agents: 1 },
    publicPrices: { count: 3, covered: [[0, 8], [20, 25]] },
    partners: { active: 2, withoutAccount: 1, withoutPrices: 1 },
    insurers: {
      active: 2, year1: { covered: [[0, 9], [21, 24]], missing: [[10, 11], [20, 20], [25, 25], [120, 120]] },
      year2: { covered: [[0, 120]], missing: [] },
    },
    deliveryEnabled: true,
  });
  assert.doesNotMatch(JSON.stringify(status), /private|example|GB82|55555|@/i);
});

test("setup UI changes language without a new request, opens the right settings, and discards a response after logout", async t => {
  const { call } = fixture(t);
  const response = await call();
  class Element extends EventTarget {
    children = [];
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(key, value) { this[key] = value; }
    focus() { this.focused = true; }
    scrollIntoView() { this.scrolled = true; }
  }
  const elements = new Map();
  const document = new EventTarget();
  document.createElement = () => new Element();
  document.getElementById = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const by = document.getElementById, panel = by("setup-panel"), language = by("language");
  language.value = "fr";
  let requests = 0;
  const pending = Promise.withResolvers();
  const fetch = async path => {
    assert.equal(path, "/api/admin/setup-status");
    return ++requests === 1 ? response.clone() : pending.promise;
  };
  runInNewContext(readFileSync(join(import.meta.dirname, "../public/setup-status.js"), "utf8"),
    { document, Event, fetch, currentUser: null });
  const session = role => document.dispatchEvent(new CustomEvent("if-session", { detail: role && { role } }));
  session("agent");
  assert.equal(panel.hidden, true);
  assert.equal(requests, 0);
  session("admin");
  await setImmediate();
  assert.equal(panel.hidden, false);
  assert.equal(panel.children[0].children[0].textContent, "Préparation du service");
  for (const [code, title] of [["en", "Service setup"], ["tr", "Hizmet hazırlığı"]]) {
    language.value = code;
    language.dispatchEvent(new Event("change"));
    assert.equal(panel.children[0].children[0].textContent, title);
  }
  assert.equal(requests, 1);
  const cards = panel.children[2].children;
  const open = index => cards[index].children[1].dispatchEvent(new Event("click"));
  open(0);
  assert.equal(by("operations-kind").value, "bank");
  open(1);
  assert.equal(by("operations-kind").value, "contact");
  open(4);
  assert.equal(by("pricing-resource").value, "partner-prices");
  open(7);
  assert.equal(by("pricing-resource").value, "insurance-cost-rates");
  open(9);
  assert.equal(by("notifications-panel").scrolled, true);
  panel.children[0].children[1].dispatchEvent(new Event("click"));
  assert.equal(requests, 2);
  session(null);
  pending.resolve(response);
  await setImmediate();
  assert.equal(panel.hidden, true);
  assert.deepEqual(panel.children, []);
});
