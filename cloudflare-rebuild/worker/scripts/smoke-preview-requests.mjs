import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validatePreviewConfig } from "./assert-preview-config.mjs";

// Creates and removes only a unique synthetic request and its private object.
if (!process.argv.includes("--remote-preview")) throw Error("Pass --remote-preview to run");
const config = readFileSync("wrangler.toml", "utf8");
assert.deepEqual(validatePreviewConfig(config), { ok: true, errors: [] });
assert.match(config, /^database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"$/m);
const origin = process.argv.includes("--original-server")
  ? "https://if-sigorta-next-preview.djamenivan12.workers.dev"
  : "https://if-sigorta-api-preview.djamenivan12.workers.dev";
const passport = "SMK" + randomUUID().replaceAll("-", "").toUpperCase();
const wrangler = (...args) => execFileSync(process.execPath,
  [resolve("node_modules/wrangler/bin/wrangler.js"), ...args],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
const sql = query => JSON.parse(wrangler("d1", "execute", "if-sigorta-preview", "--remote",
  "--config=wrangler.toml", "--command", query, "--json"))[0].results;
const get = async path => {
  const response = await fetch(origin + path);
  assert.equal(response.status, 200, path);
  return response.json();
};
const post = (path, body) => fetch(origin + path, { method: "POST",
  headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
let token;
try {
  assert.equal((await get("/ready")).ok, true);
  const province = (await get("/api/catalog/provinces")).data[0];
  const district = (await get("/api/catalog/provinces/" + province.id + "/districts")).data[0];
  const neighborhood = (await get("/api/catalog/districts/" + district.id + "/neighborhoods?limit=1")).data[0];
  assert.ok(neighborhood);
  const upload = await fetch(origin + "/api/requests/upload?type=passport", { method: "POST",
    headers: { origin, "content-type": "application/pdf", "x-file-name": "synthetic.pdf" },
    body: "%PDF-1.7\nSynthetic preview test only\n%%EOF" });
  assert.equal(upload.status, 200, "upload");
  token = (await upload.json()).uploadToken;
  assert.match(token, /^[0-9a-f]{64}$/);
  const start = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const payload = { firstName: "Synthetic", lastName: "Preview", fatherName: "Test",
    birthDate: (new Date().getUTCFullYear() - 30) + "-01-01", gender: "male", nationality: "Test",
    whatsappCountryCode: "+90", whatsappNumber: "5550000000", passportNumber: passport,
    duration: 1, hasKimlik: false, insuranceStartDate: start, preferredLanguage: "fr",
    address: { provinceId: province.id, districtId: district.id, neighborhoodId: neighborhood.id,
      street: "Synthetic", buildingNumber: "1" } };
  const documents = [{ documentType: "passport", uploadToken: token }];
  const created = await post("/api/requests", { payload, documents });
  assert.equal(created.status, 201, "create");
  const result = await created.json();
  assert.ok(result.calculatedPrice > 0);
  const replay = await post("/api/requests", { payload, documents });
  assert.equal(replay.status, 200, "replay");
  assert.equal((await replay.json()).requestCode, result.requestCode);
  assert.equal((await post("/api/requests", { payload: { ...payload, whatsappNumber: "5551111111" }, documents })).status, 409);
  const tracking = await post("/api/tracking", { requestCode: result.requestCode,
    whatsappCountryCode: "+90", whatsappNumber: "5550000000" });
  assert.equal(tracking.status, 200, "tracking");
  assert.equal((await tracking.json()).request.requestCode, result.requestCode);
  console.log("Preview request, private upload, replay, conflict and tracking passed.");
} finally {
  // Restrict every deletion to the generated passport or its exact upload token.
  const rows = sql("SELECT id,client_id FROM insurance_requests WHERE source='direct' AND passport_number='" + passport + "'");
  for (const row of rows) {
    const safeId = value => { assert.match(value, /^[0-9a-f-]{36}$/); return value; };
    const id = safeId(row.id), client = safeId(row.client_id);
    sql("DELETE FROM uploaded_documents WHERE request_id='" + id + "';" +
      "DELETE FROM request_activity WHERE request_id='" + id + "';" +
      "DELETE FROM request_identity_claims WHERE request_id='" + id + "';" +
      "DELETE FROM insurance_requests WHERE id='" + id + "';" +
      "DELETE FROM clients WHERE id='" + client + "' AND NOT EXISTS (SELECT 1 FROM insurance_requests WHERE client_id='" + client + "')");
  }
  if (token && /^[0-9a-f]{64}$/.test(token)) {
    const digest = createHash("sha256").update(token).digest("hex");
    const pending = sql("SELECT storage_key FROM pending_documents WHERE token_sha256='" + digest + "'");
    if (pending.length) {
      const key = pending[0].storage_key;
      assert.match(key, /^documents\/v1\/[0-9a-f-]{36}$/);
      wrangler("r2", "object", "delete", "if-sigorta-preview-documents/" + key,
        "--remote", "--force", "--config=wrangler.toml");
      sql("DELETE FROM pending_documents WHERE token_sha256='" + digest + "'");
      sql("DELETE FROM document_integrity WHERE storage_key='" + key + "'");
    }
  }
  console.log("Synthetic preview request cleanup completed.");
}
