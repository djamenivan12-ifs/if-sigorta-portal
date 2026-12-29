import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { derivePassword } from "../src/auth.ts";
import { validatePreviewConfig } from "./assert-preview-config.mjs";

if (!process.argv.includes("--remote-preview")) throw Error("Pass --remote-preview to run");
const config = readFileSync("wrangler.toml", "utf8");
assert.deepEqual(validatePreviewConfig(config), { ok: true, errors: [] });
assert.match(config, /^database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"$/m);
const checkPortal = process.argv.includes("--original-server");
const origin = checkPortal ? "https://if-sigorta-next-preview.djamenivan12.workers.dev" : "https://if-sigorta-api-preview.djamenivan12.workers.dev";
const partner = "smoke-partner-" + randomUUID(), actor = partner + "-user";
const email = actor + "@example.invalid", password = randomBytes(32).toString("hex"), salt = randomBytes(16).toString("hex");
const hash = await derivePassword(password, salt);
const wrangler = (...args) => execFileSync(process.execPath, [resolve("node_modules/wrangler/bin/wrangler.js"), ...args],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
const sql = query => JSON.parse(wrangler("d1", "execute", "if-sigorta-preview", "--remote", "--config=wrangler.toml", "--command", query, "--json"))[0].results;
let attempted = false;
try {
  attempted = true;
  sql("INSERT INTO auth_identities(id,role,is_active) VALUES ('" + actor + "','partner',1);" +
    "INSERT INTO auth_credentials(user_id,email,scheme,salt_hex,hash_hex) VALUES ('" + [actor,email,"scrypt-v1",salt,hash].join("','") + "');" +
    "INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id) VALUES ('" +
      [partner,partner,"Synthetic","Synthetic",email,"90","5550000000",actor].join("','") + "');" +
    "INSERT INTO partner_price_ranges(partner_id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor) VALUES ('" + partner + "',0,55,12345,23456);");
  const login = await fetch(origin + "/api/auth/login", { method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie")?.split(";")[0]; assert.ok(cookie);
  const headers = { origin, cookie, "content-type": "application/json" };
  const prices = await fetch(origin + "/api/partner/prices", { headers });
  assert.equal(prices.status, 200);
  assert.deepEqual((await prices.json()).prices, [
    { minimum_age:0, maximum_age:55, one_year_price_minor:12345, two_year_price_minor:23456 }
  ]);
  const json = (path, method, body) => fetch(origin + path, { method, headers, body: JSON.stringify(body) });
  assert.equal((await json("/api/partner/draft", "PUT", { version: 0, payload: { test: true } })).status, 200);
  assert.equal((await json("/api/partner/draft", "PUT", { version: 0, payload: {} })).status, 409);
  const quote = await json("/api/partner/insurance/price", "POST", { birthDate: "1990-01-01", duration: 1 });
  assert.equal((await quote.json()).price, 123.45);
  const upload = await fetch(origin + "/api/partner/requests/upload?type=passport", { method: "POST",
    headers: { origin, cookie, "content-type": "application/pdf", "x-file-name": "synthetic.pdf" }, body: "%PDF-1.7 synthetic partner test" });
  assert.equal(upload.status, 200);
  const token = (await upload.json()).uploadToken;
  const p = (await (await fetch(origin + "/api/catalog/provinces")).json()).data[0];
  const d = (await (await fetch(origin + "/api/catalog/provinces/" + p.id + "/districts")).json()).data[0];
  const n = (await (await fetch(origin + "/api/catalog/districts/" + d.id + "/neighborhoods?limit=1")).json()).data[0];
  const payload = { firstName: "Synthetic", lastName: "Partner", fatherName: "Test", birthDate: "1990-01-01", gender: "male",
    nationality: "Test", whatsappCountryCode: "+90", whatsappNumber: "5550000000", passportNumber: "SMK" + randomUUID(),
    duration: 1, hasKimlik: false, insuranceStartDate: new Date(Date.now()+30*86400000).toISOString().slice(0,10),
    address: { provinceId: p.id, districtId: d.id, neighborhoodId: n.id, street: "Synthetic", buildingNumber: "1" } };
  const body = { submissionId: randomUUID(), payload, documents: [{ documentType: "passport", uploadToken: token }] };
  const created = await json("/api/partner/requests", "POST", body);
  assert.equal(created.status, 201);
  const result = await created.json(); assert.equal(result.calculatedPrice, 123.45);
  if (checkPortal) {
    for(const path of ["/partenaire/dossiers", "/partenaire/dossiers/" + result.requestId]) {
      const page = await fetch(origin + path, { headers:{cookie},redirect:"manual" });
      const html = await page.text();
      assert.equal(page.status,200);
      assert.ok(html.includes(result.requestCode), "Partner pages must show the submitted synthetic request.");
      assert.ok(!html.includes('data-dgst="'), "Partner detail must render without a server error.");
    }
    assert.equal((await fetch(origin + "/api/admin/search?q=test",{headers})).status,403);
    console.log("Original partner list, detail, and isolation passed.");
  }
  assert.equal((await json("/api/partner/requests", "POST", body)).status, 200);
  const draft = await fetch(origin + "/api/partner/draft", { headers });
  assert.equal((await draft.json()).draft, null);
  console.log("Preview partner draft, pricing, private upload and submission passed.");
} finally {
  if (attempted) {
    const owned = sql("SELECT p.storage_key FROM pending_documents p JOIN pending_document_owners o ON o.token_sha256=p.token_sha256 WHERE o.partner_id='" + partner + "'");
    for (const { storage_key } of owned) {
      assert.match(storage_key, /^documents\/v1\/[0-9a-f-]{36}$/);
      wrangler("r2", "object", "delete", "if-sigorta-preview-documents/" + storage_key, "--remote", "--force", "--config=wrangler.toml");
      sql("DELETE FROM document_integrity WHERE storage_key='" + storage_key + "'");
    }
    const rows = sql("SELECT id,client_id FROM insurance_requests WHERE source='partner' AND partner_id='" + partner + "'");
    for (const { id, client_id } of rows) {
      assert.match(id, /^[0-9a-f-]{36}$/); assert.match(client_id, /^[0-9a-f-]{36}$/);
      sql("DELETE FROM partner_submission_operations WHERE request_id='" + id + "';" +
        "DELETE FROM uploaded_documents WHERE request_id='" + id + "';DELETE FROM request_activity WHERE request_id='" + id + "';" +
        "DELETE FROM request_identity_claims WHERE request_id='" + id + "';DELETE FROM insurance_requests WHERE id='" + id + "';" +
        "DELETE FROM clients WHERE id='" + client_id + "' AND NOT EXISTS (SELECT 1 FROM insurance_requests WHERE client_id='" + client_id + "');");
    }
    sql("DELETE FROM pending_documents WHERE token_sha256 IN (SELECT token_sha256 FROM pending_document_owners WHERE partner_id='" + partner + "');" +
      "DELETE FROM partner_request_drafts WHERE partner_id='" + partner + "';DELETE FROM partner_price_ranges WHERE partner_id='" + partner + "';" +
      "DELETE FROM partners WHERE id='" + partner + "';DELETE FROM auth_identities WHERE id='" + actor + "';");
    console.log("Synthetic partner cleanup completed.");
  }
}
