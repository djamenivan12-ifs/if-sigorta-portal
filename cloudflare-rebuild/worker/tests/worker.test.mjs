import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

const env = {
  APP_ENV: "preview",
  ALLOWED_ORIGINS: "https://ifsigorta.com,https://www.ifsigorta.com",
};

test("GET /health returns a non-cacheable service health response with security headers", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/health"), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(response.headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=()");
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, "if-sigorta-api");
  assert.equal(body.environment, "preview");
});

test("GET /ready fails closed when D1 or R2 is missing", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/ready"), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    ok: false,
    service: "if-sigorta-api",
    checks: { d1Reachable: false, schemaReady: false, r2Reachable: false },
  });
});

test("GET /ready succeeds only after D1 query and R2 list both succeed", async () => {
  const configured = {
    ...env,
    DB: { prepare: (query) => {
      if (query === "SELECT 1 AS ok") return { first: async () => ({ ok: 1 }) };
      assert.equal(query, "SELECT id FROM schema_migrations WHERE id IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
      return {
        bind: (...ids) => ({ all: async () => ({
          results: ["0001_control_plane", "0002_address_catalog", "0003_insurer_cost_rate_foundation", "0004_rate_change_history_trigger", "0005_rate_history_actor_context", "0006_accounting_operation_idempotency", "0007_immutable_rate_history", "0008_immutable_accounting_ledger", "0009_auth_session_foundation", "0010_public_price_ranges", "0011_preview_auth_credentials", "0012_partner_identity", "0013_request_tracking_foundation", "0014_direct_request_documents", "0015_document_cleanup_queue", "0016_payment_receipt_workflow", "0017_partner_requests_and_drafts", "0018_policy_workflow", "0019_accounting_workflows", "0020_service_settings", "0021_staff_profiles", "0022_internal_notes", "0023_renewals_notifications", "0024_archive_snapshots", "0025_account_recovery", "0026_atomic_assignments", "0027_insight_indexes", "0028_district_catalog"]
            .filter((id) => ids.includes(id))
            .map((id) => ({ id })),
        }) }),
      };
    } },
    DOCUMENTS: { list: async ({ limit }) => {
      assert.equal(limit, 1);
      return { objects: [] };
    } },
  };
  const response = await worker.fetch(new Request("https://api.example.test/ready"), configured);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).checks, { d1Reachable: true, schemaReady: true, r2Reachable: true });
});


test("GET /ready remains unavailable when D1 is reachable but the required catalog migration is missing", async () => {
  const configured = {
    ...env,
    DB: { prepare: (query) => {
      if (query === "SELECT 1 AS ok") return { first: async () => ({ ok: 1 }) };
      assert.equal(query, "SELECT id FROM schema_migrations WHERE id IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
      return { bind: (...ids) => ({ all: async () => ({
        results: ["0001_control_plane", "0002_address_catalog", "0003_insurer_cost_rate_foundation"]
          .filter((id) => ids.includes(id))
          .map((id) => ({ id })),
      }) }) };
    } },
    DOCUMENTS: { list: async () => ({ objects: [] }) },
  };
  const response = await worker.fetch(new Request("https://api.example.test/ready"), configured);
  assert.equal(response.status, 503);
  assert.deepEqual((await response.json()).checks, { d1Reachable: true, schemaReady: false, r2Reachable: true });
});

test("GET /ready reports dependency failures even when bindings exist", async () => {
  const configured = {
    ...env,
    DB: { prepare: () => ({ first: async () => { throw new Error("database unavailable"); } }) },
    DOCUMENTS: { list: async () => { throw new Error("bucket unavailable"); } },
  };
  const response = await worker.fetch(new Request("https://api.example.test/ready"), configured);
  assert.equal(response.status, 503);
  assert.deepEqual((await response.json()).checks, { d1Reachable: false, schemaReady: false, r2Reachable: false });
});

test("preflight permits an explicitly allowed origin for GET and keeps security headers", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/anything", {
    method: "OPTIONS",
    headers: { origin: "https://ifsigorta.com", "access-control-request-method": "GET" },
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://ifsigorta.com");
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  assert.equal(response.headers.get("access-control-allow-methods"), "GET, OPTIONS");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("preflight rejects a disallowed requested method even for an allowed origin", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/anything", {
    method: "OPTIONS",
    headers: { origin: "https://ifsigorta.com", "access-control-request-method": "POST" },
  }), env);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, OPTIONS");
  assert.equal(response.headers.get("access-control-allow-methods"), "GET, OPTIONS");
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});

test("preflight accepts only explicitly allowlisted request headers", async () => {
  const accepted = await worker.fetch(new Request("https://api.example.test/anything", {
    method: "OPTIONS",
    headers: {
      origin: "https://ifsigorta.com",
      "access-control-request-method": "GET",
      "access-control-request-headers": "Content-Type, Authorization, X-Request-Id",
    },
  }), env);
  assert.equal(accepted.status, 204);

  const rejected = await worker.fetch(new Request("https://api.example.test/anything", {
    method: "OPTIONS",
    headers: {
      origin: "https://ifsigorta.com",
      "access-control-request-method": "GET",
      "access-control-request-headers": "content-type, x-unapproved-header",
    },
  }), env);
  assert.equal(rejected.status, 403);
  assert.deepEqual(await rejected.json(), { error: "headers_not_allowed" });
});

test("preflight rejects an unlisted origin without reflecting it", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/anything", {
    method: "OPTIONS",
    headers: { origin: "https://evil.example", "access-control-request-method": "POST" },
  }), env);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
});

test("unknown routes return 404, while known routes reject unsupported methods with 405", async () => {
  const unknown = await worker.fetch(new Request("https://api.example.test/not-built"), env);
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: "not_found" });

  const unsupported = await worker.fetch(new Request("https://api.example.test/health", { method: "POST" }), env);
  assert.equal(unsupported.status, 405);
  assert.equal(unsupported.headers.get("allow"), "GET, OPTIONS");
  assert.deepEqual(await unsupported.json(), { error: "method_not_allowed" });
});

test("health rejects an explicitly supplied unlisted origin", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/health", {
    headers: { origin: "https://evil.example" },
  }), env);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
});

test("origin allowlist uses exact origin matching rather than prefix matching", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/health", {
    headers: { origin: "https://ifsigorta.com.attacker.example" },
  }), env);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("GET-only readiness endpoint rejects mutation methods", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/ready", {
    method: "POST",
  }), env);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, OPTIONS");
});


test("catalog endpoints use bound IDs and return only queried records", async () => {
  const calls = [];
  const configured = {
    ...env,
    DB: {
      prepare: (query) => {
        calls.push({ query, bound: [] });
        const call = calls[calls.length - 1];
        return {
          bind: (...values) => { call.bound = values; return { all: async () => ({ results: [{ id: 7, province_id: 3, name: "Çankaya" }] }) }; },
          all: async () => ({ results: [{ id: 3, name: "Ankara" }] }),
        };
      },
    },
  };
  const response = await worker.fetch(new Request("https://api.example.test/api/catalog/provinces/3/districts"), configured);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [{ id: 7, province_id: 3, name: "Çankaya" }] });
  assert.equal(calls.length, 1);
  assert.match(calls[0].query, /WHERE province_id = \?/);
  assert.deepEqual(calls[0].bound, [3]);
});

test("catalog endpoint rejects zero and unsafe integer IDs before querying D1", async () => {
  let queried = false;
  const configured = { ...env, DB: { prepare: () => { queried = true; throw new Error("should not query"); } } };
  for (const path of ["/api/catalog/provinces/0/districts", "/api/catalog/provinces/9007199254740992/districts"]) {
    const response = await worker.fetch(new Request("https://api.example.test" + path), configured);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_id" });
  }
  assert.equal(queried, false);
});

test("catalog endpoint fails closed with a generic response when D1 errors", async () => {
  const configured = { ...env, DB: { prepare: () => ({ all: async () => { throw new Error("private database detail"); } }) } };
  const response = await worker.fetch(new Request("https://api.example.test/api/catalog/provinces"), configured);
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.deepEqual(JSON.parse(body), { error: "catalog_unavailable" });
  assert.doesNotMatch(body, /private database detail/);
});


test("province catalog endpoint returns ordered query results", async () => {
  let querySeen = "";
  const configured = {
    ...env,
    DB: { prepare: (query) => {
      querySeen = query;
      return { all: async () => ({ results: [{ id: 6, name: "Ankara" }, { id: 34, name: "İstanbul" }] }) };
    } },
  };
  const response = await worker.fetch(new Request("https://api.example.test/api/catalog/provinces"), configured);
  assert.equal(response.status, 200);
  assert.match(querySeen, /FROM provinces ORDER BY name COLLATE NOCASE, id/);
  assert.deepEqual(await response.json(), { data: [{ id: 6, name: "Ankara" }, { id: 34, name: "İstanbul" }] });
});

test("neighborhood catalog endpoint binds the district ID", async () => {
  let bound;
  let querySeen = "";
  const configured = {
    ...env,
    DB: { prepare: (query) => {
      querySeen = query;
      return { bind: (...values) => {
        bound = values;
        return { all: async () => ({ results: [{ id: 33, district_id: 12, name: "Kızılay" }] }) };
      } };
    } },
  };
  const response = await worker.fetch(new Request("https://api.example.test/api/catalog/districts/12/neighborhoods"), configured);
  assert.equal(response.status, 200);
  assert.match(querySeen, /WHERE district_id = \?/);
  assert.deepEqual(bound, [12, 0, 201]);
  assert.deepEqual(await response.json(), {
    data: [{ id: 33, district_id: 12, name: "Kızılay" }],
    pagination: { limit: 200, nextCursor: null, hasMore: false },
  });
});

test("catalog routes reject write methods and do not touch D1", async () => {
  let queried = false;
  const configured = { ...env, DB: { prepare: () => { queried = true; throw new Error("unexpected query"); } } };
  const response = await worker.fetch(new Request("https://api.example.test/api/catalog/provinces", { method: "POST" }), configured);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, OPTIONS");
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
  assert.equal(queried, false);
});

test("catalog endpoint returns unavailable when D1 binding is missing", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/catalog/provinces"), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "service_unavailable" });
});
