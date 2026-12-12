import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {isDebitInspectionRoute,describeDebitHistory,inspectDebitHistory} from "./inspect-debit-history.mjs";
test("scope is limited to exact Skyline HTTPS origin and simple routes",()=>{
 assert(isDebitInspectionRoute("https://skylinegroupsigorta.com/"));
 assert(isDebitInspectionRoute("https://skylinegroupsigorta.com/app/cariHesap"));
 for(const url of ["https://other.example/app/cariHesap","http://skylinegroupsigorta.com/","https://skylinegroupsigorta.com/login","https://skylinegroupsigorta.com/app/cariHesap?x=1","https://skylinegroupsigorta.com/#x"])assert(!isDebitInspectionRoute(url));
});
test("unknown routes are blocked without evaluating the page",async()=>{
 const r=await inspectDebitHistory({url:()=>"https://other.example/",evaluate:()=>{throw Error("unexpected")}});
 assert.equal(r.status,"unsupported_route");assert.equal(r.debitVerified,false);
});
test("actual Chromium fixture recognizes structure without leaking references or values",async()=>{
 const browser=await chromium.launch({headless:true,chromiumSandbox:false});
 try{
  const p=await browser.newPage();
  await p.setContent('<h2>Kredi Hareketleri</h2><h3>PRIVATE CUSTOMER</h3><table><thead><tr><th>İşlem No</th><th>Poliçe No</th><th>İşlem Tarihi</th><th>Tutar</th><th>PRIVATE HEADER</th></tr></thead><tbody><tr><td>SECRET-REF</td><td>SECRET-POLICY</td><td>2026-12-12</td><td>345 TL</td><td>PRIVATE DATA</td></tr></tbody></table>');
  const r=await p.evaluate(describeDebitHistory);
  assert.equal(r.status,"possible_transaction_structure");assert.equal(r.tables[0].policyColumnCount,1);assert.equal(r.tables[0].visibleRows,1);
  assert(!/SECRET|PRIVATE|345|2026/.test(JSON.stringify(r)));
  await p.setContent('<table><thead><tr><th>Poliçe No</th><th>Tutar</th><th>Tarih</th></tr></thead><tbody><tr><td>SECRET</td><td>1</td><td>DATE</td></tr></tbody></table>');
  assert.equal((await p.evaluate(describeDebitHistory)).status,"no_recognized_transaction_structure");
 }finally{await browser.close()}
});
