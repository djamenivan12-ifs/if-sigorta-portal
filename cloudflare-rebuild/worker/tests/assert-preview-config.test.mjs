import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePreviewConfig } from "../scripts/assert-preview-config.mjs";

const deployedConfig = readFileSync(join(import.meta.dirname, "../wrangler.toml"), "utf8");
// Exercise the pre-provisioning and replacement paths independently of the
// database ID provisioned for this preview.
const config = deployedConfig.replace(/^database_id = ".*"$/m, 'database_id = "REPLACE_WITH_PREVIEW_D1_DATABASE_ID"');

test("the provisioned configuration passes preview preflight", () => {
  assert.deepEqual(validatePreviewConfig(deployedConfig), { ok: true, errors: [] });
});

test("automated preview requires explicit opt-out of external delivery and reminders", () => {
  for (const key of ["ENABLE_PREVIEW_DELIVERY","ENABLE_PREVIEW_REMINDERS"]) {
    for (const value of ["",key+' = "true"']) {
      const check = validatePreviewConfig(deployedConfig.replace(key+' = "false"',value));
      assert.equal(check.ok,false);
      assert.ok(check.errors.some(e=>e.includes(key)));
    }
  }
});

test("preflight rejects a different account or database even with valid identifiers", () => {
  const result=validatePreviewConfig(deployedConfig
    .replace("0df3e42981e9643906980d94796acba3","aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
    .replace("6f1cbda0-ccb3-48b0-907d-12f7a7caf63b","aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"));
  assert.equal(result.ok,false);
  assert.ok(result.errors.includes("Cloudflare account must match the provisioned preview account"));
  assert.ok(result.errors.includes("D1 must match the provisioned preview database"));
});

test("preflight rejects a different Worker name", () => {
  const result = validatePreviewConfig(deployedConfig.replace(
    'name = "if-sigorta-api-preview"', 'name = "if-sigorta-api"',
  ));
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("Worker name must be if-sigorta-api-preview"));
});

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
    "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b",
  );
  assert.deepEqual(validatePreviewConfig(readyConfig), { ok: true, errors: [] });
});

test("preflight rejects non-preview environment and production bucket", () => {
  const unsafeConfig = config
    .replace('APP_ENV = "preview"', 'APP_ENV = "production"')
    .replace('bucket_name = "if-sigorta-preview-documents"', 'bucket_name = "if-sigorta-production-documents"')
    .replace('REPLACE_WITH_PREVIEW_D1_DATABASE_ID', "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b");
  const result = validatePreviewConfig(unsafeConfig);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("APP_ENV must be preview"));
  assert.ok(result.errors.includes("bucket_name must be the preview-only R2 bucket"));
  assert.ok(result.errors.includes("production R2 bucket names are forbidden in this preview config"));
});

test("preflight rejects wildcard browser origins", () => {
  const unsafeConfig = config
    .replace('ALLOWED_ORIGINS = "https://if-sigorta-api-preview.djamenivan12.workers.dev"', 'ALLOWED_ORIGINS = "*"')
    .replace('REPLACE_WITH_PREVIEW_D1_DATABASE_ID', "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b");
  const result = validatePreviewConfig(unsafeConfig);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("ALLOWED_ORIGINS must be the exact approved origin list"));
});

test("preflight ignores similarly named keys outside their required Wrangler sections", () => {
  const readyConfig = config.replace(
    'REPLACE_WITH_PREVIEW_D1_DATABASE_ID',
    "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b",
  ) + '\n[unrelated]\ndatabase_id = "production-should-not-be-used"\n';
  assert.deepEqual(validatePreviewConfig(readyConfig), { ok: true, errors: [] });
});

test("preflight rejects duplicate D1 binding keys instead of trusting the first value", () => {
  const readyConfig = config
    .replace('REPLACE_WITH_PREVIEW_D1_DATABASE_ID', "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b")
    .replace('database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"', 'database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"\ndatabase_id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"');
  const result = validatePreviewConfig(readyConfig);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("database_id must be a real preview D1 UUID; placeholder configuration is not deployable"));
});

test("preflight rejects renamed D1 and R2 bindings", () => {
  const unsafeConfig = config
    .replace('binding = "DB"', 'binding = "OTHER_DB"')
    .replace('binding = "DOCUMENTS"', 'binding = "PUBLIC_DOCUMENTS"')
    .replace('REPLACE_WITH_PREVIEW_D1_DATABASE_ID', "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b");
  const result = validatePreviewConfig(unsafeConfig);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("D1 binding must be DB"));
  assert.ok(result.errors.includes("R2 binding must be DOCUMENTS"));
});

test("preflight rejects production routing and disabled workers.dev preview", () => {
  const validId = config.replace(
    'REPLACE_WITH_PREVIEW_D1_DATABASE_ID',
    "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b",
  );
  const routedConfig = validId + '\n[[routes]]\npattern = "ifsigorta.com/*"\n';
  const routeResult = validatePreviewConfig(routedConfig);
  assert.equal(routeResult.ok, false);
  assert.ok(routeResult.errors.includes("preview config must not define production routes or environments"));

  const disabledPreview = validId.replace("workers_dev = true", "workers_dev = false");
  const previewResult = validatePreviewConfig(disabledPreview);
  assert.equal(previewResult.ok, false);
  assert.ok(previewResult.errors.includes("workers_dev must be true for isolated preview deployment"));
});
