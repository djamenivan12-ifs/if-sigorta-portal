import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

const env = { APP_ENV: "test", ALLOWED_ORIGINS: "https://ifsigorta.com" };

function catalogEnv(rowsByQuery) {
  const calls = [];
  return {
    calls,
    DB: {
      prepare(query) {
        return {
          bind(...values) {
            calls.push({ query, values });
            return this;
          },
          async all() {
            calls.push({ query, values: [] });
            return { results: rowsByQuery[query] ?? [] };
          },
          async first() { return null; },
        };
      },
    },
  };
}

test("GET provinces returns only public address-catalog fields", async () => {
  const query = "SELECT id, name FROM provinces ORDER BY name COLLATE NOCASE, id";
  const configured = { ...env, ...catalogEnv({ [query]: [{ id: 6, name: "Ankara" }] }) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces"), configured);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [{ id: 6, name: "Ankara" }] });
});

test("district lookup binds province ID instead of interpolating it into SQL", async () => {
  const query = "SELECT id, province_id, name FROM districts WHERE province_id = ? ORDER BY name COLLATE NOCASE, id";
  const configured = { ...env, ...catalogEnv({ [query]: [{ id: 12, province_id: 6, name: "Çankaya" }] }) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces/6/districts"), configured);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [{ id: 12, province_id: 6, name: "Çankaya" }] });
  assert.ok(configured.calls.some((call) => call.query === query && call.values[0] === 6));
});

test("invalid catalog IDs are rejected", async () => {
  const configured = { ...env, ...catalogEnv({}) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces/0/districts"), configured);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_id" });
});

test("catalog routes fail closed if D1 is not configured", async () => {
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces"), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "service_unavailable" });
});

test("catalog route only accepts GET", async () => {
  const configured = { ...env, ...catalogEnv({}) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces", { method: "POST" }), configured);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, OPTIONS");
});

test("catalog SQL failures return a generic error without leaking database details", async () => {
  const configured = {
    ...env,
    DB: { prepare: () => ({ bind() { return this; }, all: async () => { throw new Error("private database detail"); }, first: async () => null }) },
  };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces"), configured);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "catalog_unavailable" });
});

test("neighborhood lookup binds district ID and returns public fields", async () => {
  const query = "SELECT id, district_id, name FROM neighborhoods_catalog WHERE district_id = ? AND id > ? ORDER BY id LIMIT ?";
  const configured = { ...env, ...catalogEnv({ [query]: [{ id: 33, district_id: 12, name: "Kızılay" }] }) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/districts/12/neighborhoods"), configured);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    data: [{ id: 33, district_id: 12, name: "Kızılay" }],
    pagination: { limit: 200, nextCursor: null, hasMore: false },
  });
  assert.ok(configured.calls.some((call) => call.query === query && call.values[0] === 12 && call.values[1] === 0 && call.values[2] === 201));
});

test("catalog rejects IDs outside JavaScript safe integer range", async () => {
  const configured = { ...env, ...catalogEnv({}) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces/9007199254740992/districts"), configured);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_id" });
});

test("catalog endpoints do not accept PATCH", async () => {
  const configured = { ...env, ...catalogEnv({}) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces/6/districts", { method: "PATCH" }), configured);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, OPTIONS");
});


test("catalog success response preserves allowlisted CORS and no-store security headers", async () => {
  const query = "SELECT id, name FROM provinces ORDER BY name COLLATE NOCASE, id";
  const configured = { ...env, ...catalogEnv({ [query]: [{ id: 6, name: "Ankara" }] }) };
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces", {
    headers: { origin: "https://ifsigorta.com" },
  }), configured);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://ifsigorta.com");
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-type") ?? "", /^application\/json; charset=utf-8$/);
});

test("catalog error response never grants CORS to an unapproved origin", async () => {
  const response = await worker.fetch(new Request("https://api.test/api/catalog/provinces", {
    headers: { origin: "https://evil.example" },
  }), { ...env, ...catalogEnv({}) });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
});
