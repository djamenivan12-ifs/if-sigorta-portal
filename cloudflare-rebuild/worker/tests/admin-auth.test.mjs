import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import worker from "../src/index.ts";

const route = "https://preview.example.test/api/admin/accounting/insurance-companies";
const env = { APP_ENV: "preview", ENABLE_PREVIEW_ADMIN_READS: "true", ALLOWED_ORIGINS: "" };
const now = () => Math.floor(Date.now() / 1000);
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const dir = join(import.meta.dirname, "../migrations");
  for (const f of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, f), "utf8"));
  for (const role of ["admin", "agent", "partner"]) db.prepare("INSERT INTO auth_identities VALUES (?, ?, 1)").run(role, role);
  for (const id of ["a", "b", "c"]) db.prepare("INSERT INTO insurance_companies(id,name,is_active) VALUES (?,?,?)").run(id, "Test " + id, id === "b" ? 0 : 1);
  const calls = [];
  const DB = { prepare(query) {
    calls.push(query);
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async first() { return db.prepare(query).get(...values) ?? null; },
      async all() { return { results: db.prepare(query).all(...values) }; },
    };
  }};
  function issue(role, { issued = now() - 1, expires = now() + 600, revoked = null } = {}) {
    const raw = randomBytes(32).toString("hex");
    const digest = createHash("sha256").update(raw).digest("hex");
    db.prepare("INSERT INTO auth_sessions VALUES (?,?,?,?,?)").run(digest, role, issued, expires, revoked);
    return { raw, digest };
  }
  function get(token, query = "", extra = {}, headers = {}) {
    return worker.fetch(new Request(route + query, { headers: { ...headers, ...(token ? { authorization: "Bearer " + token } : {}) } }), { ...env, DB, ...extra });
  }
  return { db, calls, DB, issue, get };
}

test("admin route is disabled by default and always disabled outside preview", async t => {
  const f = fixture(t);
  const {raw} = f.issue("admin");
  assert.equal((await f.get(raw, "", { ENABLE_PREVIEW_ADMIN_READS: undefined })).status, 404);
  assert.equal((await f.get(raw, "", { APP_ENV: "production" })).status, 404);
  assert.equal(f.calls.length, 0);
});

test("valid admin token reads bounded companies and paginates without leaking token data", async t => {
  const f = fixture(t);
  const {raw} = f.issue("admin");
  const first = await f.get(raw, "?limit=2");
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "no-store");
  const body = await first.json();
  assert.deepEqual(body.companies.map(x => [x.id, x.is_active]), [["a", true], ["b", false]]);
  assert.deepEqual(body.pagination, {limit:2, hasMore:true, nextCursor:"b"});
  assert.doesNotMatch(JSON.stringify(body), new RegExp(raw));
  const next = await (await f.get(raw, "?limit=2&afterId=b")).json();
  assert.deepEqual(next.companies.map(x => x.id), ["c"]);
  assert.equal(next.pagination.nextCursor, null);
});

test("missing, unknown, malformed, digest-as-token and expired credentials cannot query companies", async t => {
  const f = fixture(t);
  const valid = f.issue("admin");
  const expired = f.issue("admin", {issued:now()-600, expires:now()-1});
  for (const token of [null, "not-a-token", "f".repeat(64), valid.digest, expired.raw]) {
    assert.equal((await f.get(token)).status, 401);
  }
  assert.ok(f.calls.every(q => !q.includes("FROM insurance_companies")));
});

test("agent and partner roles are forbidden even with forged admin header", async t => {
  const f = fixture(t);
  for (const role of ["agent", "partner"]) {
    const {raw} = f.issue(role);
    assert.equal((await f.get(raw, "", {}, {"x-role":"admin"})).status, 403);
  }
  assert.ok(f.calls.every(q => !q.includes("FROM insurance_companies")));
});

test("revocation, deactivation and role change invalidate an existing session", async t => {
  const f = fixture(t);
  const one = f.issue("admin");
  f.db.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE token_sha256 = ?").run(now(), one.digest);
  assert.equal((await f.get(one.raw)).status, 401);
  const two = f.issue("admin");
  f.db.exec("UPDATE auth_identities SET is_active=0 WHERE id='admin'");
  assert.equal((await f.get(two.raw)).status, 401);
  f.db.exec("UPDATE auth_identities SET is_active=1 WHERE id='admin'");
  assert.equal((await f.get(two.raw)).status, 401);
  const three = f.issue("admin");
  f.db.exec("UPDATE auth_identities SET role='agent' WHERE id='admin'");
  assert.equal((await f.get(three.raw)).status, 401);
  assert.equal((await f.get(f.issue("admin").raw)).status, 403);
});

test("database rejects session modification, digest replacement, excessive lifetime, invalid digest and invalid role", t => {
  const f = fixture(t);
  const {digest} = f.issue("admin");
  assert.throws(() => f.db.prepare("UPDATE auth_sessions SET expires_at=expires_at+1 WHERE token_sha256=?").run(digest), /revoked once/);
  assert.throws(() => f.db.prepare("INSERT OR REPLACE INTO auth_sessions VALUES (?,?,?,?,?)").run(digest,"admin",now(),now()+600,null), /digest already exists/);
  assert.throws(() => f.issue("admin",{issued:now(),expires:now()+86401}), /CHECK constraint/);
  assert.throws(() => f.db.prepare("INSERT INTO auth_sessions VALUES (?,?,?,?,?)").run("x".repeat(64),"admin",now(),now()+600,null), /CHECK constraint/);
  assert.throws(() => f.db.exec("INSERT INTO auth_identities VALUES ('wrong','superadmin',1)"), /CHECK constraint/);
});

test("pagination validation and unsupported writes fail closed, database errors stay generic", async t => {
  const f = fixture(t);
  const {raw} = f.issue("admin");
  for (const query of ["?limit=0","?limit=501","?afterId=","?afterId="+"a".repeat(129)]) assert.equal((await f.get(raw,query)).status,400);
  const post = await worker.fetch(new Request(route,{method:"POST",headers:{authorization:"Bearer "+raw}}),{...env,DB:f.DB});
  assert.equal(post.status,405);
  const failed = await f.get(raw,"",{DB:{prepare(){throw Error("secret detail");}}});
  assert.equal(failed.status,503);
  assert.deepEqual(await failed.json(),{error:"service_unavailable"});
});
