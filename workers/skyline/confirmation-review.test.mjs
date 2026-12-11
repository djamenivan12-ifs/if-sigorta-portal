import test from "node:test";
import assert from "node:assert/strict";
import {reviewConfirmation} from "./confirmation-review.mjs";
import {expected,message} from "./confirmation-fixture.mjs";
test("matching modeled confirmation grants no purchase authorization",()=>{
 const out=reviewConfirmation(message,expected);
 assert.equal(out.status,"matched_fixture");
 assert(Object.values(out.checks).every(Boolean));
 assert.equal(out.purchasePerformed,false);
 assert.equal(out.authorizationGranted,false);
 assert(!JSON.stringify(out).includes(expected.fullName));
});
test("reject company, identity, period, premium, cost, and payment mismatch",()=>{
 for(const [original,changed,key] of [
  ["GULF SİGORTA ECO","DEMİR ECO","company"],
  ["TEST EXEMPLE","OTHER NAME","identity"],
  ["22.10.2028","22.10.2029","period"],
  ["690,00 ₺","691,00 ₺","premium"],
  ["414,00 ₺","415,00 ₺","cost"],
  ["Bayi kredisinden","Kart ile","payment"]
 ]){
  const out=reviewConfirmation(message.replace(original,changed),expected);
  assert.equal(out.status,"blocked");assert.equal(out.checks[key],false);
 }
});
test("missing, extra, repeated fields and unknown confirmation fail closed",()=>{
 for(const text of [message.replace("YSS poliçesi kesilecek","Different dialog"),message.replace("Ödeme: Bayi kredisinden",""),message+"\nTAHSİLAT: 414,00 ₺",message+"\nUnknown: 1",message+"\nExtra line"])assert.equal(reviewConfirmation(text,expected).status,"blocked");
 assert.equal(reviewConfirmation(message,{...expected,cents:0}).status,"blocked");
});
