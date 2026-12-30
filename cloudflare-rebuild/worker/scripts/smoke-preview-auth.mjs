import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { resolve } from "node:path";
import { validatePreviewConfig } from "./assert-preview-config.mjs";
import { derivePassword } from "../src/auth.ts";

// Explicit opt-in. Only a freshly generated synthetic identity is created
// and removed. Run from the worker directory with Wrangler already logged in.
if (!process.argv.includes("--remote-preview")) throw new Error("Pass --remote-preview to run the isolated smoke test");
const config = readFileSync("wrangler.toml", "utf8");
assert.deepEqual(validatePreviewConfig(config), { ok: true, errors: [] });
assert.match(config, /^database_id = "6f1cbda0-ccb3-48b0-907d-12f7a7caf63b"$/m);
const checkPortal = process.argv.includes("--original-server");
const partnerCase = process.argv.includes("--if-auto-partner");
const automatic = process.argv.includes("--if-auto") || partnerCase;
const expectSkyline = process.argv.includes("--expect-skyline-check");
if (expectSkyline) assert.ok(automatic, "Verify the latest Skyline check alongside a reservation");
if (automatic) assert.ok(checkPortal, "Use the preview portal to test automatic reservations");
const failedScreens = [];
const origin = checkPortal ? "https://if-sigorta-next-preview.djamenivan12.workers.dev" : "https://if-sigorta-api-preview.djamenivan12.workers.dev";
async function checkPages(cookie, paths) {
  const failures = [];
  for (const path of paths) {
    const page = await fetch(origin + path, { headers: { cookie }, redirect: "manual" });
    const html = await page.text();
    if (path === "/admin/if-auto") {
      assert.ok(html.includes("Émission verrouillée") && html.includes("File d’observation"));
      assert.ok(html.includes('href="/admin/dossiers?status=payment_confirmed"'));
      assert.ok(!html.includes("compteurs sont indisponibles") && !html.includes(requestCode));
    }
    // The original /tarifs page explicitly redirects to the rates tab inside <Suspense>.
    if (path === "/admin/comptabilite/tarifs") {
      const target = "/admin/comptabilite?tab=rates";
      assert.ok((page.status === 307 && page.headers.get("location") === target) ||
        (page.status === 200 && html.includes('data-dgst="NEXT_REDIRECT;replace;' + target + ';307;')));
      continue;
    }
    const ok = page.status === 200 && /<html[ >]/.test(html) &&
      !/NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK|data-dgst="[^"]+"|Application error:/.test(html) &&
      !/supabase\.(?:co|com)/i.test(html) && page.headers.get("cache-control")?.includes("no-store");
    if (!ok) {
      const reason = html.match(/NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK|data-dgst="[^"]+"|Application error:|supabase\.(?:co|com)/i)?.[0];
      console.log("Page check", path.split("/").slice(0,3).join("/"), "bytes", html.length, "cache", page.headers.get("cache-control"),
        "html", /<html[ >]/.test(html), "failure", reason?.slice(0,50) ?? "markup");
      failures.push(path.split("/").slice(0,3).join("/") + " " + page.status + " " + (reason?.slice(0,40) ?? "failed"));
    }
  }
  console.log("Original portal", paths.length - failures.length, "/", paths.length, "authenticated pages verified.");
  failedScreens.push(...failures);
}
const id = "preview-smoke-" + randomUUID();
const partnerId = id + "-partner";
const clientId = id + "-client";
const requestId = id + "-request";
const requestCode = "IF-SMOKE-" + randomUUID().replaceAll("-", "").toUpperCase();
const email = id + "@example.invalid";
const password = randomBytes(32).toString("hex");
const salt = randomBytes(16).toString("hex");
const hash = await derivePassword(password, salt);
const directory = ".wrangler/smoke-" + randomUUID();
mkdirSync(resolve(directory), { recursive: true });
const seed = directory + "/seed.sql";
const cleanup = directory + "/cleanup.sql";
const wrangler = (...args) => execFileSync(process.execPath,
  [resolve("node_modules/wrangler/bin/wrangler.js"), ...args],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
const run = file => wrangler("d1","execute","if-sigorta-preview","--remote","--config=wrangler.toml","--file="+file);
const query = sql => JSON.parse(wrangler("d1", "execute", "if-sigorta-preview", "--remote", "--config=wrangler.toml", "--command", sql, "--json"))[0].results;
let attempted = false;
try {
  writeFileSync(seed, "INSERT INTO auth_identities(id,role,is_active) VALUES ('" + id + "','admin',1);\n" +
    "INSERT INTO auth_identities(id,role,is_active) VALUES ('" + partnerId + "','partner',1);\n" +
    "INSERT INTO auth_credentials(user_id,email,scheme,salt_hex,hash_hex) VALUES ('" +
    [id, email, "scrypt-v1", salt, hash].join("','") + "');\n" +
    "INSERT INTO auth_credentials(user_id,email,scheme,salt_hex,hash_hex) VALUES ('" +
    [partnerId, partnerId + "@example.invalid", "scrypt-v1", salt, hash].join("','") + "');\n" +
    "INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number,auth_user_id) VALUES ('" +
    [partnerId, partnerId, "Synthetic", "Synthetic", partnerId + "@example.invalid", "90", "0000000000", partnerId].join("','") + "');\n" +
    "INSERT INTO clients(id,last_name,first_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES ('" +
    [clientId, "Synthetic", "Test", "Synthetic", "1990-01-01", "male", "TR", "90", "5550000000", "Test", "1"].join("','") + "');\n" +
    "INSERT INTO insurance_requests(id,request_code,client_id,passport_number,insurance_duration_years,calculated_age,calculated_price_minor,status,has_kimlik,source,partner_id) VALUES ('" +
    [requestId, requestCode, clientId, "SYNTHETIC", "2", "36", "12345", "waiting_payment", "0", partnerCase?"partner":"direct"].join("','") +
    "',"+(partnerCase?"'"+partnerId+"'":"NULL")+");\n", { flag: "wx" });
  attempted = true;
  run(seed);
  const login = await fetch(origin + "/api/auth/login", { method: "POST",
    headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  assert.equal(login.status, 200, "login status");
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.match(cookie ?? "", /^__Host-if_session=[0-9a-f]{64}$/);
  const session = await fetch(origin + "/api/auth/session", { headers: { cookie, origin } });
  assert.equal(session.status, 200, "session status");
  assert.equal((await session.json()).user.id, id);
  if (checkPortal) {
    const result = await fetch(origin + "/api/admin/search?q=" + encodeURIComponent(requestCode),{headers:{cookie}});
    assert.equal(result.status,200);
    const search = await result.json();
    assert.equal(search.rows[0]?.code,requestCode);
    assert.ok(search.rows[0]?.clientName);
  }
  if (checkPortal) await checkPages(cookie, [
    "/admin/acces", "/admin/dashboard", "/admin/dashboard?view=analysis", "/admin/dossiers", "/admin/dossiers/" + requestId,
    "/admin/clients", "/admin/clients/" + clientId, "/admin/agents", "/admin/agents/nouveau",
    "/admin/agents/performance", "/admin/partenaires", "/admin/partenaires/nouveau", "/admin/partenaires/" + partnerId,
    "/admin/partenaires/tarifs", "/admin/comptabilite", "/admin/comptabilite/tarifs", "/admin/comptabilite?tab=rates", "/admin/parametres",
    "/admin/notifications", "/admin/paiements", "/admin/polices", "/admin/profil", "/admin/recherche",
    "/admin/renouvellements", "/admin/statistiques", "/admin/archives", "/admin/if-auto",
  ]);
  const setupResponse = await fetch(origin + "/api/admin/setup-status", { headers: { cookie, origin } });
  assert.equal(setupResponse.status, 200, "admin setup checks");
  const setup = await setupResponse.json();
  assert.equal(setup.deliveryEnabled, false);
  let expectedMode = automatic ? true : null;
  const checkObservation = async () => {
    const result = await fetch(origin + "/api/admin/if-auto/status", {headers:{cookie, origin},redirect:"error"});
    assert.equal(result.status,200);
    assert.match(result.headers.get("cache-control"),/no-store/);
    const state = await result.json();
    for (const key of ["canPurchase","canUpload","canClaim"]) assert.equal(state[key],false,key);
    // The manual scenario pre-assigns its own case. It stays manual even after activation.
    assert.equal(typeof state.automatic,"boolean");
    expectedMode ??= state.automatic;
    for (const key of ["enabled","workerReady","automatic"]) assert.equal(state[key],expectedMode,key);
    if (expectSkyline) {
      assert.equal(state.skyline?.outcome,"verified_closed");
      assert.ok(Number.isFinite(Date.parse(state.skyline.checkedAt)));
    }
    assert.equal(state.queuedJobCount,0);
    return state;
  };
  const beforePayment = await checkObservation();
  assert.ok(setup.accounts.admins > 0 && setup.publicPrices.count > 0);
  for (const directory of ["insurer-options","partner-options"]) {
    const result = await fetch(origin + "/api/admin/pricing/" + directory, { headers: { cookie, origin } });
    assert.equal(result.status, 200, directory);
    assert.ok((await result.json()).rows.every(row =>
      Object.keys(row).every(key => ["id","name","code","is_active"].includes(key))));
  }
  assert.equal((await fetch(origin + "/api/partner/me", { headers: { cookie, origin } })).status, 403);
  const queue = await fetch(origin + "/api/admin/requests?q=" + encodeURIComponent(requestCode), { headers: { cookie, origin } });
  assert.equal(queue.status, 200);
  assert.equal((await queue.json()).rows[0].id, requestId);
  const claim = () => fetch(origin + "/api/admin/requests/" + requestId + "/claim", {
    method: "POST", headers: { cookie, origin } });
  if (!automatic) {
    assert.equal((await claim()).status, 200);
    const unassign = await fetch(origin + "/api/admin/requests/" + requestId + "/assign", {
      method: "PATCH", headers: { cookie, origin, "content-type": "application/json" }, body: JSON.stringify({ agentId: null }) });
    assert.equal(unassign.status, 200);
  }
  const partnerLogin = await fetch(origin + "/api/auth/login", { method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: partnerId + "@example.invalid", password }) });
  assert.equal(partnerLogin.status, 200);
  const partnerCookie = partnerLogin.headers.get("set-cookie")?.split(";")[0];
  assert.ok(partnerCookie);
  const sendReceipt = operationId => {
    const form = new FormData();
    form.set("operationId",operationId);
    form.set("file", new Blob(["%PDF-1.7\nSynthetic receipt\n%%EOF"], { type: "application/pdf" }), "synthetic.pdf");
    if (partnerCase) return fetch(origin+"/api/partner/requests/"+requestId+"/payment",{
      method:"POST", headers:{origin,cookie:partnerCookie},body:form,redirect:"error"});
    for (const [key, value] of Object.entries({ requestCode, whatsappCountryCode: "+90", whatsappNumber: "5550000000" })) form.set(key, value);
    return fetch(origin + "/api/tracking/payment-receipt", { method: "POST", headers: { origin }, body: form });
  };
  const receiptOperation = randomUUID();
  assert.equal((await sendReceipt(receiptOperation)).status, 200, "receipt upload");
  assert.equal((await sendReceipt(receiptOperation)).status, 200, "receipt replay");
  const detail = async () => {
    const response = await fetch(origin + "/api/admin/requests/" + requestId, { headers: { cookie, origin } });
    assert.equal(response.status, 200); return response.json();
  };
  const receipt = await fetch(origin + "/api/admin/requests/" + requestId + "/payment-receipt", { headers: { cookie, origin } });
  assert.equal(receipt.status, 200, "private receipt download");
  assert.match(await receipt.text(), /^%PDF-1.7/);
  assert.equal((await fetch(origin + "/api/admin/requests/" + requestId + "/payment-receipt")).status, 401);
  const decide = body => fetch(origin + "/api/admin/requests/" + requestId + "/status", {
    method: "POST", headers: { cookie, origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  let payment = (await detail()).payment;
  const rejection = { operationId: randomUUID(), paymentId: payment.id, paymentSubmittedAt: payment.submitted_at,
    action: "reject_payment", rejectionReason: "Synthetic test" };
  assert.equal((await decide(rejection)).status, 200, "reject");
  assert.equal((await decide(rejection)).status, 200, "decision replay");
  assert.equal((await sendReceipt(randomUUID())).status, 200, "receipt reupload");
  payment = (await detail()).payment;
  const confirmation={ operationId: randomUUID(), paymentId: payment.id, paymentSubmittedAt: payment.submitted_at,
    action: "confirm_payment" };
  assert.equal((await decide(confirmation)).status, 200, "confirm");
  assert.equal((await decide(confirmation)).status, 200, "confirmation replay");
  const afterPayment = await checkObservation();
  assert.equal(afterPayment.confirmed,beforePayment.confirmed+1);
  if (!automatic) assert.equal(afterPayment.manual.assigned,beforePayment.manual.assigned+1);
  else {
    assert.equal(afterPayment.reserved,beforePayment.reserved+1,"one exclusive hold");
    const endpoint=origin+"/api/admin/if-auto/reservations";
    const holds=await fetch(endpoint,{headers:{cookie,origin},redirect:"error"});
    assert.equal(holds.status,200);
    const ours=(await holds.json()).reservations.filter(h=>h.code===requestCode);
    assert.equal(ours.length,1);
    const hold=ours[0];
    assert.match(hold.id,/^[0-9a-f]{32}$/);
    assert.equal(hold.source,partnerCase?"partner":"direct");
    const page=await fetch(origin+"/admin/if-auto",{headers:{cookie},redirect:"error"});
    const html=await page.text();
    assert.ok(page.status===200 && html.includes(requestCode) && html.includes("Reprendre manuellement"),"visible reservation");
    if (expectSkyline) {
      assert.ok(html.includes("Connexion vérifiée · Session fermée") && html.includes("Dernier contrôle le "));
      console.log("IF AUTO verified. The authenticated dashboard displays the closed Skyline check.");
    }
    assert.equal((await claim()).status,409,"parallel handling blocked");
    const denied=await fetch(endpoint+"/"+hold.id+"/release",{
      method:"POST",headers:{origin,cookie:partnerCookie,"x-request-id":hold.id},redirect:"error"});
    assert.equal(denied.status,403,"even the case owner cannot release an IF AUTO hold");
    const handover = confirm => fetch(endpoint+"/"+hold.id+"/release",{
      method:"POST",headers:{origin,cookie,...(confirm?{"x-request-id":hold.id}:{})},redirect:"error"});
    assert.equal((await handover(false)).status,403,"no implicit release");
    for(let i=0;i<2;i++){
      const result=await handover(true);
      assert.equal(result.status,200,"handover");
      assert.deepEqual(await result.json(),{success:true,manual:true,canPurchase:false});
    }
    const manual=await checkObservation();
    assert.equal(manual.reserved,beforePayment.reserved);
    assert.equal(manual.handovers,beforePayment.handovers+1);
    assert.equal((await claim()).status,200,"manual handling restored");
    console.log("IF AUTO verified. One hold, duplicate confirmation ignored, conflict blocked, one confirmed handover.");
  }
  if (checkPortal) {
    const list = await fetch(origin+"/admin/dossiers?status=payment_confirmed", {headers:{cookie},redirect:"error"});
    assert.equal(list.status,200);
    assert.ok((await list.text()).includes(requestCode),"Confirmed payment appears in the IF AUTO manual work list");
  }
  if (checkPortal) await checkPages(partnerCookie, [
    "/partenaire/tableau-de-bord", "/partenaire/dossiers", "/partenaire/mes-tarifs",
    "/partenaire/nouvelle-demande", "/partenaire/profil",
  ]);
  assert.equal((await fetch(origin + "/api/admin/if-auto/status", { headers: { cookie: partnerCookie, origin } })).status, 403);
  assert.equal((await fetch(origin + "/api/admin/if-auto/status")).status, 401);
  assert.equal((await fetch(origin + "/api/admin/if-auto/reservations", {headers:{cookie:partnerCookie,origin}})).status,403);
  assert.equal((await fetch(origin + "/api/admin/if-auto/reservations")).status,401);
  console.log("IF AUTO verified. Manual handling retained for the synthetic payment and partner access denied.");
  assert.equal((await fetch(origin + "/api/admin/setup-status", { headers: { cookie: partnerCookie, origin } })).status, 403);
  const profile = await fetch(origin + "/api/partner/me?id=other", { headers: { cookie: partnerCookie, origin } });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).partner.id, partnerId);
  assert.equal((await fetch(origin + "/api/admin/requests/" + requestId, { headers: { cookie: partnerCookie, origin } })).status, 403);
  assert.equal((await fetch(origin + "/api/partner/requests/" + requestId, { headers: { cookie: partnerCookie, origin } })).status, partnerCase?200:404);
  const track = phone => fetch(origin + "/api/tracking", { method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ requestCode, whatsappCountryCode: "+90", whatsappNumber: phone }) });
  const tracking = await track("5550000000");
  if (partnerCase) {
    assert.equal(tracking.status,404,"partner records stay outside public tracking");
    console.log("IF AUTO verified. Partner receipt, reservation, handover and private partner access passed.");
  } else {
    assert.equal(tracking.status, 200);
    const tracked = await tracking.json();
    assert.equal(tracked.request.requestCode, requestCode);
    assert.equal(tracked.payment.status, "confirmed");
  }
  assert.equal((await track("5551111111")).status, 404);
  const logout = await fetch(origin + "/api/auth/logout", { method: "POST", headers: { cookie, origin } });
  assert.equal(logout.status, 200, "logout status");
  assert.deepEqual(failedScreens, []);
  assert.equal((await fetch(origin + "/api/auth/session", { headers: { cookie, origin } })).status, 401);
  console.log("Preview authentication smoke test passed.");
} finally {
  if (attempted) {
    const objects = query("SELECT storage_key FROM payment_receipt_objects WHERE request_id='" + requestId + "'");
    for (const { storage_key } of objects) {
      assert.match(storage_key, /^documents\/v1\/[0-9a-f-]{36}$/);
      wrangler("r2", "object", "delete", "if-sigorta-preview-documents/" + storage_key, "--remote", "--force", "--config=wrangler.toml");
    }
    const releaseTestHold = automatic ?
      "UPDATE if_auto_reservations SET released_by='"+id+"',released_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') "+
      "WHERE request_id='"+requestId+"' AND released_at IS NULL AND EXISTS (SELECT 1 FROM insurance_requests WHERE id='"+
      requestId+"' AND request_code='"+requestCode+"' AND client_id='"+clientId+"');\n"+
      "DELETE FROM if_auto_observations WHERE request_id='"+requestId+"';\n" : "";
    writeFileSync(cleanup, releaseTestHold + "DELETE FROM payment_decision_operations WHERE request_id = '" + requestId + "';\n" +
      "DELETE FROM payment_receipt_current WHERE payment_id IN (SELECT id FROM payments WHERE request_id = '" + requestId + "');\n" +
      "DELETE FROM request_activity WHERE request_id = '" + requestId + "';\n" +
      "DELETE FROM notification_outbox WHERE request_id = '" + requestId + "';\n" +
      "DELETE FROM insurance_renewals WHERE request_id = '" + requestId + "';\n" +
      "DELETE FROM payments WHERE request_id = '" + requestId + "';\n" +
      "DELETE FROM payment_receipt_objects WHERE request_id = '" + requestId + "';\n" +
      "DELETE FROM insurance_requests WHERE id = '" + requestId + "';\n" +
      "DELETE FROM insurer_request_events WHERE request_id = '" + requestId + "';\n" +
      "DELETE FROM clients WHERE id = '" + clientId + "';\n" +
      "DELETE FROM partners WHERE id = '" + partnerId + "';\n" +
      "DELETE FROM auth_identities WHERE id IN ('" + id + "','" + partnerId + "');\n", { flag: "wx" });
    run(cleanup);
  }
  for (const file of [seed, cleanup]) {
    try { unlinkSync(resolve(file)); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  rmdirSync(resolve(directory));
}
