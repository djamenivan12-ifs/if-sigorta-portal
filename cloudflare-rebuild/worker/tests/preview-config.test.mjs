import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const config = readFileSync(join(import.meta.dirname, "../wrangler.toml"), "utf8");

function linesStartingWith(prefix) {
  return config.split("\n").map((line) => line.trim()).filter((line) => line.startsWith(prefix));
}

test("Worker config stays in preview environment", () => {
  assert.deepEqual(linesStartingWith("name ="), ['name = "if-sigorta-api-preview"']);
  assert.deepEqual(linesStartingWith("workers_dev ="), ["workers_dev = true"]);
  assert.match(config, /^APP_ENV = "preview"$/m);
});

test("D1 binding is named and migration directory is explicit", () => {
  assert.match(config, /^binding = "DB"$/m);
  assert.match(config, /^database_name = "if-sigorta-preview"$/m);
  assert.match(config, /^migrations_dir = "migrations"$/m);
});

test("D1 uses the provisioned preview database ID", () => {
  assert.match(config, /^database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"$/m);
  assert.doesNotMatch(config, /REPLACE_WITH_PREVIEW_D1_DATABASE_ID/);
});

test("document binding uses the preview-only R2 bucket", () => {
  assert.match(config, /^binding = "DOCUMENTS"$/m);
  assert.match(config, /^bucket_name = "if-sigorta-preview-documents"$/m);
  assert.doesNotMatch(config, /^bucket_name = "[^"]*production[^"]*"$/mi);
});

test("browser origin allowlist is explicit and does not use wildcard", () => {
  assert.match(config, /^ALLOWED_ORIGINS = "https:\/\/if-sigorta-api-preview\.djamenivan12\.workers\.dev"$/m);
  assert.doesNotMatch(config, /^ALLOWED_ORIGINS = "\*"$/m);
});
