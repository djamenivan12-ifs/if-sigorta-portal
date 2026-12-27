import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import worker from "../src/index.ts";
import { derivePassword, sessionToken } from "../src/auth.ts";

const origin = "https://preview.example.test";
const env = { APP_ENV: "preview", ALLOWED_ORIGINS: "", ENABLE_PREVIEW_AUTH: "true",
  AUTH_ORIGIN: origin, AUTH_RATE_LIMIT_KEY: "a".repeat(64) };
const password = "synthetic test password";

async function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const name of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, name), "utf8"));
  db.exec("INSERT INTO auth_identities VALUES ('test-admin','admin',1)");
  const salt = randomBytes(16).toString("hex");
  const hash = await derivePassword(password, salt);
  db.prepare("INSERT INTO auth_credentials VALUES (?,?,?,?,?)").run("test-admin", "test@example.test", "scrypt-v1", salt, hash);
  const DB = { prepare(sql) {
    let args = [];
    return { bind(...values) { args = values; return this; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; } };
  }};
  const fetch = (path, init = {}, overrides = {}) => worker.fetch(new Request(origin + path, init), { ...env, DB, ...overrides });
  const login = (pw = password, email = "test@example.test", extra = {}) => fetch("/api/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json", ...extra },
    body: JSON.stringify({ email, password: pw }),
  });
  return { db, DB, fetch, login };
}

test("login issues a secure opaque cookie, session verifies, logout revokes", async t => {
  const f = await fixture(t);
  const signedIn = await f.login();
  assert.equal(signedIn.status, 200);
  const cookie = signedIn.headers.get("set-cookie");
  assert.match(cookie, /^__Host-if_session=[0-9a-f]{64}; Max-Age=28800; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
  const headers = { cookie: cookie.split(";")[0], origin };
  const session = await f.fetch("/api/auth/session", { headers });
  assert.deepEqual(await session.json(), { success: true, user: { id: "test-admin", role: "admin" } });
  const logout = await f.fetch("/api/auth/logout", { method: "POST", headers });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await f.fetch("/api/auth/session", { headers })).status, 401);
});

test("authentication is preview-only, requires exact origin and secret, and rejects malformed input", async t => {
  const f = await fixture(t);
  assert.equal((await f.fetch("/api/auth/session", {}, { APP_ENV: "production" })).status, 404);
  assert.equal((await f.fetch("/api/auth/session", {}, { ENABLE_PREVIEW_AUTH: "false" })).status, 404);
  assert.equal((await f.fetch("/api/auth/session", {}, { AUTH_RATE_LIMIT_KEY: "" })).status, 503);
  assert.equal((await f.fetch("/api/auth/login", { method: "POST" })).status, 403);
  assert.equal((await f.fetch("/api/auth/login", { method: "POST", headers: { origin: "https://other.example" } })).status, 403);
  assert.equal((await f.fetch("/api/auth/login", { method: "POST", headers: { origin, "content-type": "application/json" }, body: "x".repeat(2049) })).status, 400);
  assert.equal((await f.login("wrong")).status, 401);
  assert.equal((await f.login(password, "unknown@example.test")).status, 401);
});

test("failed login attempts are limited and credential changes revoke sessions", async t => {
  const f = await fixture(t);
  const signedIn = await f.login();
  const cookie = signedIn.headers.get("set-cookie").split(";")[0];
  f.db.exec("UPDATE auth_credentials SET email = 'changed@example.test' WHERE user_id = 'test-admin'");
  assert.equal((await f.fetch("/api/auth/session", { headers: { cookie } })).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await f.login("wrong", "blocked@example.test")).status, 401);
  const blocked = await f.login("wrong", "blocked@example.test");
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
});

test("ambiguous cookies and malformed authorization fail closed", () => {
  const token = "a".repeat(64);
  assert.equal(sessionToken(new Request(origin, { headers: { cookie: `__Host-if_session=${token}; __Host-if_session=${token}` } }), true), null);
  assert.equal(sessionToken(new Request(origin, { headers: { authorization: "Bearer " + token.toUpperCase() } }), true), null);
});

test("partner profile is scoped to the active association of the verified identity", async t => {
  const f = await fixture(t);
  f.db.exec("INSERT INTO auth_identities VALUES ('test-partner','partner',1)");
  f.db.exec("INSERT INTO auth_credentials SELECT 'test-partner','partner@example.test',scheme,salt_hex,hash_hex FROM auth_credentials WHERE user_id='test-admin'");
  f.db.exec("INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id) VALUES ('partner-1','P1','Example','Manager','partner@example.test','90','0000000000','test-partner')");
  const admin = await f.login();
  const adminCookie = admin.headers.get("set-cookie").split(";")[0];
  assert.equal((await f.fetch("/api/partner/me", { headers: { cookie: adminCookie } })).status, 403);
  const login = await f.login(password, "partner@example.test");
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const profile = await f.fetch("/api/partner/me?id=other", { headers: { cookie } });
  assert.deepEqual(await profile.json(), { success: true, partner: {
    id: "partner-1", code: "P1", companyName: "Example", managerName: "Manager", email: "partner@example.test", isActive: true,
  } });
  f.db.exec("UPDATE partners SET is_active=0 WHERE id='partner-1'");
  assert.equal((await f.fetch("/api/partner/me", { headers: { cookie } })).status, 401);
  const newLogin = await f.login(password, "partner@example.test");
  const newCookie = newLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await f.fetch("/api/partner/me", { headers: { cookie: newCookie } })).status, 403);
});
