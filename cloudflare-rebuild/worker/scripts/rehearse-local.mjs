// Local only. No Wrangler account, persistent state, external URLs or real documents.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { derivePassword } from "../src/auth.ts";
import { probeIfAutoPreview } from "./if-auto-preview-status.mjs";

// Use the exact compiler and runtime shipped with the pinned Wrangler version.
process.env.WRANGLER_SEND_METRICS = "false";
const { unstable_splitSqlQuery } = await import("wrangler");
const fromWrangler = createRequire(import.meta.resolve("wrangler"));
const { Miniflare, convertV4MiniflareOptions } = fromWrangler("miniflare");
const { build } = fromWrangler("esbuild");
const root = join(import.meta.dirname, "..");
const config = readFileSync(join(root, "wrangler.toml"), "utf8");
const compatibilityDate = config.match(/^compatibility_date\s*=\s*"([^"]+)"/m)[1];
const flags = Object.fromEntries([...config.matchAll(/^(ENABLE_PREVIEW_[A-Z_]+)\s*=\s*"(true|false)"/gm)]
  .map(([, key, value]) => [key, value]));
const candidate = process.argv.includes("--candidate");
const release = candidate || process.argv.includes("--release");
const original = !candidate && process.argv.includes("--original-server");
if(original && release) throw Error("Use --candidate for the original release with synthetic bindings.");
const directory = resolve(process.env.IF_PORTAL_BUILD ?? join(root,candidate?"../portal/.build/candidate":"../portal/.build/server"));
const origin = release ? "https://ifsigorta.com" : "https://preview.test";
const observationKey = randomBytes(32).toString("hex");
const { outputFiles } = candidate ? {outputFiles:[]} : await build({
  ...(original ? {
    stdin: {resolveDir:directory, contents:
      'import {portalApi} from "./contracts.mjs";import api from '+JSON.stringify(join(root,"src/index.ts").replaceAll("\\","/"))+
      ';export default { fetch(request,env) {return portalApi(request,{DB:env.DB,API:{fetch:r=>api.fetch(r,env)}})} };'},
    tsconfig:join(directory,"tsconfig.json"),
  } : {entryPoints:[join(root, release ? "src/release.ts" : "src/index.ts")]}), bundle: true, write: false,
  format: "esm", platform: "neutral", external: ["node:*"],
});
let outbound = 0;
const runtime = candidate ? (await import("../../portal/server/rehearse-candidate.mjs")).runtime(directory)
  : {modules:true,script:outputFiles[0].text};
// Long Windows profile paths can exceed workerd's SQLite path limit.
// Miniflare creates and removes its own unique subdirectory on disposal.
if (process.platform === "win32" && tmpdir().length > root.length) process.env.TEMP = root;
const options = {
  host: "127.0.0.1", port: 0, cf: false,
  ...runtime, compatibilityDate,
  outboundService() { outbound++; throw new Error("External requests are disabled"); },
  d1Databases: [release ? "RELEASE_DB":"DB"], r2Buckets: [release ? "RELEASE_DOCUMENTS":"DOCUMENTS"],
  bindings: release ? { AUTH_RATE_LIMIT_KEY: randomBytes(32).toString("hex"),
    ...(candidate?{IF_PORTAL_PHASE:"portal",IF_PORTAL_ORIGIN:origin}:{}) } : {
    ...flags, APP_ENV: "preview", AUTH_ORIGIN: origin, ALLOWED_ORIGINS: origin,
    IF_AUTO_PREVIEW_STATUS_SECRET: observationKey,
    AUTH_RATE_LIMIT_KEY: randomBytes(32).toString("hex"), ENABLE_PREVIEW_DELIVERY: "false",
  },
};
if(candidate){
  const {checkTransition}=await import("../../portal/server/rehearse-candidate.mjs");
  await checkTransition({dir:directory,Miniflare,convert:convertV4MiniflareOptions,options});
}
const mf = new Miniflare(convertV4MiniflareOptions(options));

const password = randomBytes(24).toString("hex");
const email = "admin@example.invalid";
async function seed(db) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derivePassword(password, salt);
  await db.batch([
    db.prepare("INSERT INTO auth_identities VALUES ('admin','admin',1)"),
    db.prepare("INSERT INTO auth_credentials(user_id,email,scheme,salt_hex,hash_hex) VALUES ('admin',?,'scrypt-v1',?,?)")
      .bind(email, salt, hash),
    db.prepare("INSERT INTO provinces(id,name) VALUES (1,'Province')"),
    db.prepare("INSERT INTO districts(id,province_id,name) VALUES (10,1,'District')"),
    db.prepare("INSERT INTO district_catalog(district_id,entries,entry_count) VALUES (10,?,1)")
      .bind(JSON.stringify([[100,501,"Neighborhood"]])),
    db.prepare("INSERT INTO insurance_price_ranges(id,minimum_age,maximum_age,one_year_price_minor,two_year_price_minor) VALUES (1,0,120,12345,23456)"),
    db.prepare("INSERT INTO insurance_companies(id,name) VALUES ('company','Synthetic')"),
    db.prepare("INSERT INTO insurance_cost_rates(id,insurance_company_id,min_age,max_age,duration_years,real_cost_minor,effective_from) VALUES ('rate','company',0,120,2,10000,'2020-01-01')"),
  ]);
}

let checks = 0;
let cookie;
async function call(path, { status = 200, staff = false, json, body, headers = {}, method } = {}) {
  if (staff) headers.cookie = cookie;
  if (json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(json);
  }
  if (body instanceof FormData) {
    const multipart = new Response(body);
    headers["content-type"] = multipart.headers.get("content-type");
    body = await multipart.arrayBuffer();
  }
  method ??= body === undefined ? "GET" : "POST";
  const res = await mf.dispatchFetch(origin + path, { method, headers: { origin, ...headers }, body, redirect:"manual" });
  assert.equal(res.status, status, method + " " + path + " expected " + status + ", got " + res.status);
  checks++;
  return res;
}
const json = async (path, options) => (await call(path, options)).json();
const pdf = name => "%PDF-1.7\nSynthetic " + name + "\n%%EOF";
function upload(fields, key, name) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set(key, new Blob([pdf(name)], { type: "application/pdf" }), name + ".pdf");
  return form;
}

try {
  const db = await mf.getD1Database(release ? "RELEASE_DB":"DB");
  const dir = join(root, "migrations");
  const files = readdirSync(dir).filter(n => n.endsWith(".sql")).sort();
  for (const file of files) {
    const statements = unstable_splitSqlQuery(readFileSync(join(dir, file), "utf8"));
    try {
      await db.batch(statements.map(sql => db.prepare(sql)));
    } catch (cause) {
      throw new Error("Failed to apply local migration " + file, { cause });
    }
  }
  assert.deepEqual((await db.prepare("SELECT id FROM schema_migrations ORDER BY id").all()).results.map(r => r.id),
    files.map(name => name.slice(0, -4)));
  if (release) {
    assert.equal((await mf.dispatchFetch(origin + "/ready")).status, 503);
    const lock = readFileSync(join(root,"scripts/release-lock.sql"), "utf8");
    await db.batch(unstable_splitSqlQuery(lock).map(sql => db.prepare(sql)));
    assert.equal((await mf.dispatchFetch(origin + "/")).status, 503);
    if(candidate)assert.equal((await mf.dispatchFetch(origin + "/if-sigorta-logo.png")).status,503);
    await db.prepare("UPDATE site_release SET enabled=1 WHERE origin=?").bind(origin).run();
    assert.equal((await mf.dispatchFetch("https://preview.test/health")).status, 404);
    assert.equal((await mf.dispatchFetch(origin + "/api/auth/login", {method:"POST"})).status, 403);
    assert.equal((await mf.dispatchFetch(origin + "/api/requests", {method:"POST", headers:{origin:"https://preview.test"}})).status, 403);
    assert.equal((await json("/health")).environment, "production");
    console.log("Local release lock, hostname, origin and missing configuration checks passed.");
  }
  assert.equal((await json("/ready")).ok, true);
  console.log("Local D1 + R2 ready, " + files.length + " migrations applied.");
  await seed(db);
  if (!release) {
    const report = await probeIfAutoPreview(observationKey, (url,init) =>
      mf.dispatchFetch(origin+new URL(url).pathname,init));
    assert.equal(report.status,"connected_staging_status_only");
    assert.equal(report.queueState,"empty");
    assert.equal(report.canClaim,false);
    checks++;
  }

  const quote = { birthDate: "1990-01-01", duration: 2 };
  const phone = { whatsappCountryCode: "+90", whatsappNumber: "5550000000" };
  assert.equal((await json("/api/insurance/price", { json: quote })).price, 234.56);
  const { uploadToken } = await json("/api/requests/upload?type=passport", {
    headers: { "content-type": "application/pdf", "x-file-name": "passport.pdf" }, body: pdf("passport"),
  });
  const submission = {
    payload: { ...quote, ...phone, firstName: "Example", lastName: "Test", fatherName: "Parent",
      gender: "male", nationality: "TR", hasKimlik: false, insuranceStartDate: "2099-01-01",
      passportNumber: "TEST123", calculatedPrice: 0,
      address: { provinceId: "1", districtId: "10", neighborhoodId: "100", street: "Street", buildingNumber: "1" } },
    documents: [{ documentType: "passport", uploadToken }],
  };
  const created = await json("/api/requests", { json: submission, status: 201 });
  assert.equal(created.calculatedPrice, 234.56);
  const { requestCode } = created;
  assert.equal((await json("/api/requests", { json: submission })).requestCode, requestCode);
  const tracking = { requestCode, ...phone };
  const track = () => json("/api/tracking", { json: tracking });
  assert.equal((await track()).request.status, "waiting_payment");
  await call("/api/tracking", { json: { ...tracking, whatsappNumber: "5551111111" }, status: 404 });
  console.log("Server quote, private passport upload, request replay and customer tracking passed.");

  const login = await call("/api/auth/login", { json: { email, password } });
  cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(/^__Host-if_session=[0-9a-f]{64}$/.test(cookie));
  assert.equal((await json("/api/auth/session", { staff: true })).user.id, "admin");
  const { rows } = await json("/api/admin/requests?q=" + encodeURIComponent(requestCode), { staff: true });
  assert.equal(rows.length, 1);
  const request = "/api/admin/requests/" + rows[0].id;
  const overview = () => json("/api/admin/if-auto/status", {staff:true});
  await call("/api/admin/if-auto/status", {status:401});
  await call("/api/if-auto/worker/status", {status:404});
  const initial = await overview();
  assert.equal(initial.confirmed,0);
  assert.equal(initial.enabled,false);
  assert.equal(initial.workerReady,false);
  assert.equal(initial.canPurchase,false);
  if(candidate){
    const {checkPages}=await import("../../portal/server/rehearse-candidate.mjs");
    await checkPages({call,requestCode,request});
  }
  await call(request + "/claim", { staff: true, method: "POST" });
  const passport = await db.prepare("SELECT id FROM uploaded_documents").first("id");
  const passportPath = request + "/documents/" + passport;
  await call(passportPath, { status: 401 });
  assert.equal(await (await call(passportPath, { staff: true })).text(), pdf("passport"));
  const submitReceipt = (operationId, name = "receipt", status = 200) => call("/api/tracking/payment-receipt", {
    body: upload({ ...tracking, operationId }, "file", name), status,
  });
  const operation = randomUUID();
  await submitReceipt(operation);
  await submitReceipt(operation);
  await submitReceipt(operation, "conflicting", 409);
  await call(request + "/payment-receipt", { status: 401 });
  assert.equal(await (await call(request + "/payment-receipt", { staff: true })).text(), pdf("receipt"));
  const decide = data => call(request + "/status", { staff: true, json: data });
  const payment = async () => {
    const { payment } = await json(request, { staff: true });
    return { operationId: randomUUID(), paymentId: payment.id, paymentSubmittedAt: payment.submitted_at };
  };
  const reject = { ...await payment(), action: "reject_payment", rejectionReason: "Synthetic test" };
  await decide(reject);
  await decide(reject);
  assert.equal((await track()).request.status, "payment_rejected");
  await submitReceipt(randomUUID(), "corrected");
  assert.equal(await (await call(request + "/payment-receipt", { staff: true })).text(), pdf("corrected"));
  const confirmation = { ...await payment(), action: "confirm_payment" };
  await decide(confirmation);
  await decide(confirmation);
  assert.equal((await track()).payment.status, "confirmed");
  const assigned = await overview();
  assert.equal(assigned.confirmed,1);
  assert.equal(assigned.manual.assigned,1);
  assert.equal(assigned.queuedJobCount,0);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM if_auto_observations").first("n"),0);
  console.log("Staff login, assignment, private receipt, rejection, resubmission and approval passed.");

  const { options } = await json(request + "/insurance-options", { staff: true });
  assert.equal(options[0].id, "company");
  await decide({ action: "start_policy", insuranceCompanyId: options[0].id });
  assert.equal((await overview()).confirmed,0);
  assert.equal(await db.prepare("SELECT actual_insurance_cost_minor FROM insurance_requests").first("actual_insurance_cost_minor"), 10000);
  const policy = (year, operationId) => json(request + "/policy", { staff: true,
    body: upload({ operationId, policyStartDate: "2099-01-01", policyEndDate: "2101-01-01" }, "year" + year, "policy-" + year) });
  const download = (policyYear, status = 200, client = tracking) =>
    call("/api/tracking/policy", { json: { ...client, policyYear }, status });
  const first = randomUUID();
  assert.equal((await policy(1, first)).completed, false);
  await policy(1, first);
  await download(1, 404);
  assert.equal((await policy(2, randomUUID())).completed, true);
  const published = await track();
  assert.equal(published.request.status, "policy_available");
  assert.equal(published.policy.available, true);
  await download(1, 404, { ...tracking, whatsappNumber: "5551111111" });
  for (const year of [1, 2]) {
    const res = await download(year);
    assert.equal(res.headers.get("content-type"), "application/octet-stream");
    assert.match(res.headers.get("content-disposition"), /^attachment;.*\.pdf$/);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(await res.text(), pdf("policy-" + year));
  }
  const accounting="/api/admin/accounting/";
  const readSummary=()=>json(accounting+"summary",{staff:true});
  const summary=await readSummary();
  assert.equal(summary.period.margin,13456);
  const {rows:eligible}=await json(accounting+"refundable?code="+encodeURIComponent(requestCode),{staff:true});
  assert.equal(eligible[0].remaining,23456);
  const refundId=randomUUID();
  const submitRefund=()=>{
    const form=new FormData();
    for(const [key,value] of Object.entries({paymentId:eligible[0].paymentId,operationId:refundId,
      amount:"10.05",date:summary.today,method:"cash",reason:"Synthetic adjustment",reference:"LOCAL-TEST"}))form.set(key,value);
    return call(accounting+"refunds",{staff:true,body:form});
  };
  await submitRefund();
  await submitRefund();
  assert.equal((await readSummary()).period.margin,12451);
  await call(accounting+"refunds",{staff:true,method:"PATCH",json:{id:refundId,reason:"Synthetic correction"}});
  assert.equal((await readSummary()).period.margin,13456);
  console.log("Partial refund, duplicate protection, void and margin reconciliation passed.");
  await db.batch(["one","two"].map(id=>db.prepare(
    "INSERT INTO partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number) VALUES (?,?,?,'Test',?,'90','5550000000')"
  ).bind(id,id,id,id+"@example.invalid")));
  const grid="/api/admin/pricing/partner-grids";
  const original=await json(grid,{staff:true});
  assert.equal(original.partnerCount,2);
  const submissionGrid={operationId:randomUUID(),revision:original.revision,rows:[
    {minimum_age:0,maximum_age:120,one_year_price_minor:11500,two_year_price_minor:22500,is_active:1}
  ]};
  for(let i=0;i<2;i++)assert.equal((await json(grid,{staff:true,method:"PUT",json:submissionGrid})).partnerCount,2);
  await call(grid,{staff:true,method:"PUT",json:{...submissionGrid,operationId:randomUUID()},status:409});
  const verified=await json(grid,{staff:true});
  assert.equal(verified.rangeCount,2);assert.deepEqual(verified.rows,submissionGrid.rows);
  console.log("Partner grid applied to two partners, replayed and protected against stale changes.");
  if (candidate || process.argv.includes("--original-server")) {
    const {rehearseForms}=await import("../../portal/server/forms-test.mjs");
    await rehearseForms({call,json,db,requestCode,request});
  }
  await call("/api/auth/logout", { staff: true, method: "POST" });
  await call("/api/auth/session", { staff: true, status: 401 });
  console.log("Insurer cost, two policy years, protected PDF downloads and session revocation passed.");

  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM insurance_requests").first("n"), 1);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM insurance_policies").first("n"), 2);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM insurance_renewals").first("n"), 1);
  assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);

  const pending = await db.prepare("SELECT template, status, attempts FROM notification_outbox ORDER BY template").all();
  assert.deepEqual(pending.results.map(row => row.template), ["payment_admin", "payment_admin", "policy_available"]);
  assert.ok(pending.results.every(row => row.status === "pending" && row.attempts === 0));
  const referenced = await db.prepare(
    "SELECT storage_key FROM uploaded_documents " +
    "UNION ALL SELECT storage_key FROM payment_receipt_objects WHERE state = 'adopted' " +
    "UNION ALL SELECT storage_path AS storage_key FROM insurance_policies ORDER BY storage_key"
  ).all();
  const stored = await (await mf.getR2Bucket(release ? "RELEASE_DOCUMENTS":"DOCUMENTS")).list();
  assert.equal(stored.truncated, false);
  assert.equal(stored.objects.length, 5);
  assert.deepEqual(stored.objects.map(o => o.key).sort(), referenced.results.map(r => r.storage_key));
  if (release) {
    await db.prepare("UPDATE site_release SET enabled=0 WHERE origin=?").bind(origin).run();
    assert.equal((await mf.dispatchFetch(origin + "/ready")).status,503);
    assert.equal((await mf.dispatchFetch(origin + "/api/contact-settings")).status,503);
    if(candidate){
      assert.equal((await mf.dispatchFetch(origin + "/admin/dashboard")).status,503);
      assert.equal((await mf.dispatchFetch(origin + "/if-sigorta-logo.png")).status,503);
    }
    assert.equal((await db.prepare("SELECT count(*) n FROM insurance_requests").first()).n,1);
    console.log("Local emergency stop preserved the request and disabled access.");
  }
  assert.equal(outbound, 0);
  console.log("All five R2 objects accounted for in D1, renewal recorded, notifications queued only.");
  console.log("Local rehearsal passed. " + checks + " HTTP checks, no foreign key violations or outbound traffic.");
} finally {
  await mf.dispose();
}
