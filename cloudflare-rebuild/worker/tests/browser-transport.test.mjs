import test from "node:test";
import assert from "node:assert/strict";
import { uploadDocument, sendReceipt, sendPartnerReceipt, signIn, signOut } from "../../../lib/cloudflare/portal.ts";

const file = () => new File(["%PDF-1.4 synthetic"], "synthetic.pdf", { type: "application/pdf" });
const token = "a".repeat(64);

test("document uploads keep the real same-site origin under a no-referrer page policy", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return Response.json({ success: true, documentType: "passport", uploadToken: token });
  });
  for (const partner of [false, true]) {
    const doc = file();
    assert.deepEqual(await uploadDocument(doc, "passport", partner), { documentType: "passport", uploadToken: token });
    const { url, options } = calls.at(-1);
    assert.equal(url, (partner ? "/api/partner/requests/upload" : "/api/requests/upload") + "?type=passport");
    assert.equal(options.method, "POST");
    assert.equal(options.mode, "same-origin");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "origin");
    assert.equal(options.body, doc);
  }
});

test("upload errors distinguish an invalid file from origin, throttling, and server failures", async t => {
  let status = 400;
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status }));
  for (const [code, message] of [[400,/Document refusé/],[413,/10 Mo/],[403,/Envoi non autorisé/],[429,/Trop de tentatives/],[503,/temporairement indisponible/]]) {
    status = code;
    await assert.rejects(uploadDocument(file(), "passport"), message);
  }
});

test("payment receipts and authentication share the same origin-preserving transport", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return Response.json(url === "/api/auth/session" ? { user: { role: "admin" } } : {});
  });
  await sendReceipt(file(), { requestCode: "TEST", whatsappCountryCode: "+90", whatsappNumber: "5550000000" });
  await sendPartnerReceipt(file(), "synthetic");
  await signIn("synthetic@example.invalid", "synthetic-password", "staff");
  await signOut();
  assert.equal(calls.filter(call => call.options.method === "POST").length, 4);
  for (const { options } of calls) {
    assert.equal(options.mode, "same-origin");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "origin");
  }
});
