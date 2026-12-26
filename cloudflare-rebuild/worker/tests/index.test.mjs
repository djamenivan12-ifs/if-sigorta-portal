import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

const env = {
  APP_ENV: "test",
  ALLOWED_ORIGINS: "https://ifsigorta.com,https://www.ifsigorta.com",
};

test("health responds for server-to-server requests without Origin", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
});

test("health returns CORS permission for an allowlisted origin", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health", {
    headers: { Origin: "https://ifsigorta.com" },
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://ifsigorta.com");
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
});

test("rejects an explicitly supplied origin that is not allowlisted", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health", {
    headers: { Origin: "https://attacker.example" },
  }), env);
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("preflight rejects an unapproved origin", async () => {
  const response = await worker.fetch(new Request("https://worker.test/api/requests", {
    method: "OPTIONS",
    headers: { Origin: "https://attacker.example" },
  }), env);
  assert.equal(response.status, 403);
});

test("preflight permits an allowlisted origin", async () => {
  const response = await worker.fetch(new Request("https://worker.test/api/requests", {
    method: "OPTIONS",
    headers: { Origin: "https://ifsigorta.com" },
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://ifsigorta.com");
});

test("unknown paths remain not found", async () => {
  const response = await worker.fetch(new Request("https://worker.test/no-such-route"), env);
  assert.equal(response.status, 404);
});


function mockDb({ provinces = [], districts = [], neighborhoods = [], fail = false } = {}) {
  const calls = [];
  return {
    calls,
    prepare(query) {
      calls.push({ query, values: [] });
      const call = calls[calls.length - 1];
      return {
        bind(...values) { call.values = values; return this; },
        async all() {
          if (fail) throw new Error("synthetic database failure");
          if (query.includes("FROM provinces")) return { results: provinces };
          if (query.includes("FROM districts")) return { results: districts };
          if (query.includes("FROM neighborhoods")) return { results: neighborhoods };
          return { results: [] };
        },
        async first() {
          if (fail) throw new Error("synthetic database failure");
          return { ok: 1 };
        },
      };
    },
  };
}

test("ready fails closed when D1 and R2 bindings are missing", async () => {
  const response = await worker.fetch(new Request("https://worker.test/ready"), env);
  assert.equal(response.status, 503);
  assert.deepEqual((await response.json()).checks, { d1Reachable: false, r2Reachable: false });
});

test("ready succeeds only when D1 and R2 probes both succeed", async () => {
  const DB = mockDb();
  let r2Probed = false;
  const response = await worker.fetch(new Request("https://worker.test/ready"), {
    ...env, DB, DOCUMENTS: { async list() { r2Probed = true; return { objects: [] }; } },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
  assert.equal(r2Probed, true);
  assert.equal(DB.calls[0].query, "SELECT 1 AS ok");
});

test("public province catalog uses a parameterized D1 read and returns rows", async () => {
  const DB = mockDb({ provinces: [{ id: 6, name: "Ankara" }, { id: 34, name: "İstanbul" }] });
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/provinces"), { ...env, DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [{ id: 6, name: "Ankara" }, { id: 34, name: "İstanbul" }] });
  assert.match(DB.calls[0].query, /FROM provinces/);
  assert.deepEqual(DB.calls[0].values, []);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("district catalog binds the validated province ID", async () => {
  const DB = mockDb({ districts: [{ id: 101, province_id: 6, name: "Çankaya" }] });
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/provinces/6/districts"), { ...env, DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [{ id: 101, province_id: 6, name: "Çankaya" }] });
  assert.deepEqual(DB.calls[0].values, [6]);
});

test("neighborhood catalog binds the validated district ID", async () => {
  const DB = mockDb({ neighborhoods: [{ id: 1, district_id: 101, name: "Kızılay" }] });
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/districts/101/neighborhoods"), { ...env, DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [{ id: 1, district_id: 101, name: "Kızılay" }] });
  assert.deepEqual(DB.calls[0].values, [101]);
});

test("catalog refuses unsupported methods before querying D1", async () => {
  const DB = mockDb();
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/provinces", { method: "POST" }), { ...env, DB });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, OPTIONS");
  assert.equal(DB.calls.length, 0);
});

test("catalog fails closed when D1 binding is missing", async () => {
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/provinces"), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "service_unavailable" });
});

test("catalog returns a generic error without leaking database details", async () => {
  const DB = mockDb({ fail: true });
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/provinces"), { ...env, DB });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "catalog_unavailable" });
  assert.doesNotMatch(await response.text(), /synthetic database failure/);
});

test("unsafe integer catalog ID is rejected", async () => {
  const DB = mockDb();
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/provinces/9007199254740992/districts"), { ...env, DB });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_id" });
  assert.equal(DB.calls.length, 0);
});
