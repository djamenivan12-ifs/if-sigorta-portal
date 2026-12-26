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
