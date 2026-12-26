import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePreviewConfig } from "../scripts/assert-preview-config.mjs";

const config = readFileSync(join(import.meta.dirname, "../wrangler.toml"), "utf8");

test("preflight blocks current config while preview D1 ID is still a placeholder", () => {
  const result = validatePreviewConfig(config);
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, [
    "database_id must be a real preview D1 UUID; placeholder configuration is not deployable",
  ]);
});

test("preflight accepts a valid preview-only configuration", () => {
  const readyConfig = config.replace(
    'REPLACE_WITH_PREVIEW_D1_DATABASE_ID',
    "12345678-abcd-1234-abcd-1234567890ab",
  );
  assert.deepEqual(validatePreviewConfig(readyConfig), { ok: true, errors: [] });
});

test("preflight rejects non-preview environment and production bucket", () => {
  const unsafeConfig = config
    .replace('APP_ENV = "preview"', 'APP_ENV = "production"')
    .replace('bucket_name = "if-sigorta-preview-documents"', 'bucket_name = "if-sigorta-production-documents"')
    .replace('REPLACE_WITH_PREVIEW_D1_DATABASE_ID', "12345678-abcd-1234-abcd-1234567890ab");
  const result = validatePreviewConfig(unsafeConfig);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("APP_ENV must be preview"));
  assert.ok(result.errors.includes("bucket_name must be the preview-only R2 bucket"));
  assert.ok(result.errors.includes("production R2 bucket names are forbidden in this preview config"));
});

test("preflight rejects wildcard browser origins", () => {
  const unsafeConfig = config
    .replace('ALLOWED_ORIGINS = "https://ifsigorta.com,https://www.ifsigorta.com"', 'ALLOWED_ORIGINS = "*"')
    .replace('REPLACE_WITH_PREVIEW_D1_DATABASE_ID', "12345678-abcd-1234-abcd-1234567890ab");
  const result = validatePreviewConfig(unsafeConfig);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("ALLOWED_ORIGINS must be the exact approved origin list"));
});
