import test from "node:test";
import assert from "node:assert/strict";
import { summarizeQuoteTables,requestSupervisedQuote } from "./supervised-quote.mjs";
import { coverageAnniversary } from "./supervised-prepare.mjs";
test("anniversary dates are exact and leap ambiguity is not guessed",()=>{
 assert.equal(coverageAnniversary("2027-10-22",2),"2029-10-22");
 assert.equal(coverageAnniversary("2028-02-29",1),null);
});
test("compare observed Tahsilat only, never select an eligible offer",()=>{
 const out=summarizeQuoteTables([{headers:["Poliçe Fiyatı","Tahsilat"],rows:[["10 ₺","414,00 ₺"],["5 ₺","498,00 ₺"]]}]);
 assert.equal(out.lowestObservedCents,41400);
 assert.equal(out.eligibleOfferSelected,false);
 assert.equal(summarizeQuoteTables([{headers:["Tahsilat","Tahsilat"],rows:[["10 ₺","20 ₺"]]}]).lowestObservedCents,null);
 assert.equal(summarizeQuoteTables([{headers:["Tahsilat"],rows:[["414 ₺"],["invalid"]]}]).lowestObservedCents,null);
});
test("quote requires verified start and explicit consent",async()=>{
 await assert.rejects(()=>requestSupervisedQuote(null,{startDateVerified:false},()=> "DEVIS"));
 assert.deepEqual(await requestSupervisedQuote(null,{startDateVerified:true,endDateDetected:false},()=> "STOP"),{quotePerformed:false,purchasePerformed:false});
});
