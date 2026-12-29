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

function mockDb({ provinces = [], districts = [], neighborhoods = [], migrations = [
  "0001_control_plane",
  "0002_address_catalog",
  "0003_insurer_cost_rate_foundation",
  "0004_rate_change_history_trigger",
  "0005_rate_history_actor_context",
  "0006_accounting_operation_idempotency",
  "0007_immutable_rate_history",
  "0008_immutable_accounting_ledger",
  "0009_auth_session_foundation",
  "0010_public_price_ranges",
  "0011_preview_auth_credentials",
  "0012_partner_identity",
  "0013_request_tracking_foundation",
  "0014_direct_request_documents",
  "0015_document_cleanup_queue",
  "0016_payment_receipt_workflow",
  "0017_partner_requests_and_drafts",
  "0018_policy_workflow",
  "0019_accounting_workflows", "0020_service_settings", "0021_staff_profiles", "0022_internal_notes", "0023_renewals_notifications", "0024_archive_snapshots", "0025_account_recovery", "0026_atomic_assignments", "0027_insight_indexes", "0028_district_catalog", "0029_portal_history", "0030_access_delivery",
], fail = false } = {}) {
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
          if (query.includes("FROM schema_migrations")) return { results: migrations.filter((id) => call.values.includes(id)).map((id) => ({ id })) };
          if (query.includes("FROM provinces")) return { results: provinces };
          if (query.includes("FROM districts")) return { results: districts };
          if (query.includes("FROM neighborhoods")) {
            if (query.includes("AND id > ? ORDER BY id LIMIT ?")) {
              const [districtId, afterId, requestedLimit] = call.values;
              const rows = neighborhoods
                .filter((row) => row.district_id === districtId && row.id > afterId)
                .sort((a, b) => a.id - b.id)
                .slice(0, requestedLimit);
              return { results: rows };
            }
            return { results: neighborhoods };
          }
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
  assert.deepEqual((await response.json()).checks, { d1Reachable: false, schemaReady: false, r2Reachable: false });
});

test("ready succeeds only when D1 and R2 probes both succeed", async () => {
  const DB = mockDb();
  let r2Probed = false;
  const response = await worker.fetch(new Request("https://worker.test/ready"), {
    ...env, DB, DOCUMENTS: { async list() { r2Probed = true; return { objects: [] }; } },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.checks, { d1Reachable: true, schemaReady: true, r2Reachable: true });
  assert.equal(r2Probed, true);
  assert.equal(DB.calls[0].query, "SELECT 1 AS ok");
  assert.equal(DB.calls[1].query, "SELECT id FROM schema_migrations WHERE id IN (" + Array(30).fill("?").join(", ") + ")");
  assert.deepEqual(DB.calls[1].values, [
    "0001_control_plane",
    "0002_address_catalog",
    "0003_insurer_cost_rate_foundation",
    "0004_rate_change_history_trigger",
    "0005_rate_history_actor_context",
    "0006_accounting_operation_idempotency",
  "0007_immutable_rate_history",
  "0008_immutable_accounting_ledger",
  "0009_auth_session_foundation",
  "0010_public_price_ranges",
  "0011_preview_auth_credentials",
  "0012_partner_identity",
  "0013_request_tracking_foundation",
  "0014_direct_request_documents",
  "0015_document_cleanup_queue",
  "0016_payment_receipt_workflow",
  "0017_partner_requests_and_drafts",
    "0018_policy_workflow",
    "0019_accounting_workflows", "0020_service_settings", "0021_staff_profiles", "0022_internal_notes", "0023_renewals_notifications", "0024_archive_snapshots", "0025_account_recovery", "0026_atomic_assignments", "0027_insight_indexes", "0028_district_catalog", "0029_portal_history", "0030_access_delivery",
  ]);
});

test("ready fails closed when any required baseline migration is missing", async () => {
  const DB = mockDb({ migrations: ["0001_control_plane", "0002_address_catalog", "0003_insurer_cost_rate_foundation"] });
  const response = await worker.fetch(new Request("https://worker.test/ready"), {
    ...env,
    DB,
    DOCUMENTS: { async list() { return { objects: [] }; } },
  });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.checks.d1Reachable, true);
  assert.equal(body.checks.schemaReady, false);
  assert.equal(body.checks.r2Reachable, true);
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

test("neighborhood catalog uses bounded keyset pagination and returns a cursor", async () => {
  const rows = [
    { id: 1, district_id: 101, name: "A" },
    { id: 2, district_id: 101, name: "B" },
    { id: 3, district_id: 101, name: "C" },
  ];
  const DB = mockDb({ neighborhoods: rows });
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/districts/101/neighborhoods?limit=2&afterId=0"), { ...env, DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    data: rows.slice(0, 2),
    pagination: { limit: 2, nextCursor: 2, hasMore: true },
  });
  assert.match(DB.calls[0].query, /id > \? ORDER BY id LIMIT \?/);
  assert.deepEqual(DB.calls[0].values, [101, 0, 3]);
});

test("neighborhood pagination resumes after cursor and marks final page", async () => {
  const rows = [
    { id: 1, district_id: 101, name: "A" },
    { id: 2, district_id: 101, name: "B" },
    { id: 3, district_id: 101, name: "C" },
  ];
  const DB = mockDb({ neighborhoods: rows });
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/districts/101/neighborhoods?limit=2&afterId=2"), { ...env, DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    data: rows.slice(2),
    pagination: { limit: 2, nextCursor: null, hasMore: false },
  });
  assert.deepEqual(DB.calls[0].values, [101, 2, 3]);
});

test("neighborhood pagination rejects invalid, unsafe, or excessive limits", async () => {
  const DB = mockDb();
  for (const query of ["?limit=0", "?limit=501", "?limit=abc", "?afterId=-1", "?afterId=9007199254740992"]) {
    const response = await worker.fetch(new Request(`https://worker.test/api/catalog/districts/101/neighborhoods${query}`), { ...env, DB });
    assert.equal(response.status, 400, query);
    assert.deepEqual(await response.json(), { error: "invalid_pagination" });
  }
  assert.equal(DB.calls.length, 0);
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
});

test("unsafe integer catalog ID is rejected", async () => {
  const DB = mockDb();
  const response = await worker.fetch(new Request("https://worker.test/api/catalog/provinces/9007199254740992/districts"), { ...env, DB });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_id" });
  assert.equal(DB.calls.length, 0);
});
