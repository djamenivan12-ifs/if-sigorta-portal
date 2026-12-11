import test from "node:test";
import assert from "node:assert/strict";
import {reviewSyntheticFinancialIntent} from "./financial-intent-preview.mjs";
const now=Date.parse("2026-12-11T10:00:00Z"),stamp=new Date(now).toISOString();
const quote={environment:"synthetic_provider_memory",status:"synthetic_quote_candidate",purchasePerformed:false,providerContacted:false,financialInputsVerified:false,coverageVerifiedInFixture:true,durationYears:2,candidate:{company:"GULF",product:"ECO",cents:82800,paymentMode:"agency_credit"}};
const facts={environment:"isolated_accounting_fixture",companyCode:"skyline",durationYears:2,age:26,approvedProducts:[{company:"GULF",product:"ECO"}],rateCents:82800,clientPriceCents:120000,confirmedPaymentCents:120000,capCents:100000,ledgerCents:200000,providerCreditCents:208172,quoteObservedAt:stamp,creditObservedAt:stamp,unresolvedIntent:false};
test("total two-year cost, integer margin and separate balances; no authorization",()=>{
 const out=reviewSyntheticFinancialIntent(quote,facts,now);
 assert.equal(out.status,"synthetic_intent_ready");assert.equal(out.grossMarginCents,37200);assert.equal(out.projectedProviderCreditCents,125372);assert.equal(out.projectedLedgerCreditCents,117200);assert.equal(out.authorizationGranted,false);assert.equal(out.purchasePerformed,false);
});
test("blocks stale evidence, mismatches, cap, both balances and uncertain commitment",()=>{
 for(const [changes,reason] of [[{rateCents:41400},"configured_rate_mismatch"],[{confirmedPaymentCents:100000},"payment_amount_mismatch"],[{clientPriceCents:80000,confirmedPaymentCents:80000},"negative_gross_margin"],[{capCents:80000},"server_cap_exceeded"],[{providerCreditCents:80000},"provider_credit_insufficient"],[{ledgerCents:80000},"ledger_credit_insufficient"],[{unresolvedIntent:true},"unresolved_purchase_intent"],[{creditObservedAt:new Date(now-30001).toISOString()},"stale_observation"],[{approvedProducts:[]},"unapproved_product"],[{rateCents:82800.5},"invalid_money"]]){
  const out=reviewSyntheticFinancialIntent(quote,{...facts,...changes},now);assert.equal(out.reason,reason);assert.equal(out.authorizationGranted,false);
 }
 assert.equal(reviewSyntheticFinancialIntent({...quote,purchasePerformed:true},facts,now).reason,"invalid_simulation_quote");
 assert.equal(reviewSyntheticFinancialIntent(quote,{...facts,durationYears:1},now).reason,"invalid_accounting_context");
});
