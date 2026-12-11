import test from "node:test";
import assert from "node:assert/strict";
import {parseAvailableCredit,isCreditDashboard} from "./inspect-credit.mjs";
test("dashboard balance in integer kuruş including zero",()=>{
 assert.equal(parseAvailableCredit("2.081,72 ₺"),208172);
 assert.equal(parseAvailableCredit("0,00 TL"),0);
 assert.equal(parseAvailableCredit("1000 ₺"),100000);
});
test("reject ambiguous, negative or combined dashboard amounts",()=>{
 for(const v of ["2.081 ₺","2,081 ₺","-2,00 ₺","100","100 ₺ 200 ₺","100,2 ₺","100 ₺\n200 ₺"])assert.throws(()=>parseAvailableCredit(v));
});
test("read-only credit inspection restricted to observed dashboard origin and route",()=>{
 assert(isCreditDashboard("https://skylinegroupsigorta.com/"));
 for(const v of ["https://skylinegroupsigorta.com/login","https://skylinegroupsigorta.com/app/ysSatinAlma","https://other.example/","https://skylinegroupsigorta.com/?test=1"])assert(!isCreditDashboard(v));
});
