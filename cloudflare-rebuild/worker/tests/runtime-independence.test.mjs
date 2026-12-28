import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = name => readFileSync(join(root, name), "utf8");

test("the Worker and site do not import the former backend or call its hosted APIs", () => {
  const legacy = /supabase|\.postgrest\.org|\bgotrue\b|\.vercel\.app\b/i;
  for (const folder of ["src", "public"]) {
    const files = readdirSync(join(root, folder), { recursive: true })
      .filter(file => /\.(?:[cm]?[tj]sx?|html|css|json)$/i.test(file) || file === "_headers");
    assert.ok(files.length > 0, folder);
    for (const file of files) {
      assert.equal(legacy.test(read(join(folder, file))), false, "Review runtime dependency in " + file);
    }
  }
  for (const config of ["wrangler.toml", "wrangler.release.jsonc", "package.json"]) {
    assert.equal(legacy.test(read(config)), false, config);
  }
  assert.match(read("public/_headers"), /(?:^|;\s*)connect-src 'self'(?:;|$)/m);
});

test("the release binds directly to its own D1 and R2 resources", () => {
  const config = JSON.parse(read("wrangler.release.jsonc"));
  assert.deepEqual(config.d1_databases.map(d => [d.binding,d.database_name]),
    [["RELEASE_DB", "if-sigorta-production"]]);
  assert.deepEqual(config.r2_buckets.map(r => [r.binding,r.bucket_name]),
    [["RELEASE_DOCUMENTS", "if-sigorta-production-documents"]]);
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
});
