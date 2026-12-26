import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const config = readFileSync(join(import.meta.dirname, "../wrangler.toml"), "utf8");

function linesStartingWith(prefix) {
  return config.split("\n").map((line) => line.trim()).filter((line) => line.startsWith(prefix));
}

test("Worker config stays in preview environment", () => {
  assert.deepEqual(linesStartingWith("name ="), ['name = "if-sigorta-api"']);
  assert.deepEqual(linesStartingWith("workers_dev ="), ["workers_dev = true"]);
  assert.match(config, /^APP_ENV = "preview"$/m);
});

test("D1 binding is named and migration directory is explicit", () => {
  assert.match(config, /^binding = "DB"$/m);
  assert.match(config, /^database_name = "if-sigorta-preview"$/m);
  assert.match(config, /^migrations_dir = "migrations"$/m);
});

test("unprovisioned D1 ID remains an explicit blocker rather than a guessed ID", () => {
  assert.match(config, /^database_id = "REPLACE_WITH_PREVIEW_D1_DATABASE_ID"$/m);
  assert.doesNotMatch(config, /^database_id = "[0-9a-f-]{36}"$/m);
});

test("document binding uses the preview-only R2 bucket", () => {
  assert.match(config, /^binding = "DOCUMENTS"$/m);
  assert.match(config, /^bucket_name = "if-sigorta-preview-documents"$/m);
  assert.doesNotMatch(config, /^bucket_name = "[^"]*production[^"]*"$/mi);
});

test("browser origin allowlist is explicit and does not use wildcard", () => {
  assert.match(config, /^ALLOWED_ORIGINS = "https:\/\/ifsigorta\.com,https:\/\/www\.ifsigorta\.com"$/m);
  assert.doesNotMatch(config, /^ALLOWED_ORIGINS = "\*"$/m);
});
