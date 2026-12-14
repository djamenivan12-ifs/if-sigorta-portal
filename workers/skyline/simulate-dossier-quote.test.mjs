import test from "node:test";
import assert from "node:assert/strict";
import {simulateReservedDossierQuote} from "./simulate-dossier-quote.mjs";
import {PROTOCOL} from "./worker-status-contract.mjs";
const dossier={passport:"FIXTURE123",kimlik:"",hasKimlik:false,kimlikExpirationDate:"",startDate:"2027-01-01",durationYears:1,birthDate:"2000-01-01",firstName:"TEST",lastName:"EXEMPLE",gender:"Erkek",originalNationality:"CG",nationalityCode:"COG",province:"TEST PROVINCE",district:"TEST DISTRICT",address:"TEST ADDRESS"};
const response={protocol:PROTOCOL,mode:"local_test_dossier",providerMappingVerified:false,canPurchase:false,canUpload:false,dossier};
test("new one-year and existing two-year simulated flow without disclosure",async()=>{
 const one=await simulateReservedDossierQuote(response);
 assert.equal(one.status,"synthetic_quote_candidate");assert.equal(one.candidate.cents,41400);assert.equal(one.lookupMode,"new");assert.equal(one.documentField,"passport");
 const two=await simulateReservedDossierQuote({...response,dossier:{...dossier,hasKimlik:true,kimlikExpirationDate:"2025-01-01",startDate:"2025-01-01",durationYears:2}},{scenario:"existing"});
 assert.equal(two.status,"synthetic_quote_candidate");assert.equal(two.candidate.cents,82800);assert.equal(two.lookupMode,"existing");assert.equal(two.identityFieldsPreserved,true);
 for(const out of [one,two]){assert.equal(out.addressAndPeriodWritten,true);assert.equal(out.originalNationalityPreserved,true);assert.equal(out.requiresContractIdentityCheck,true);assert.equal(out.purchasePerformed,false);assert.equal(out.providerContacted,false);assert(!JSON.stringify(out).includes("FIXTURE123"));assert(!JSON.stringify(out).includes("EXEMPLE"));}
});
test("Kimlik-only, unknown mapping, bad lookup and quote failures",async()=>{
 const kimlik=await simulateReservedDossierQuote({...response,dossier:{...dossier,passport:"",kimlik:"99000000000",hasKimlik:true,kimlikExpirationDate:"2027-01-01"}});
 assert.equal(kimlik.documentField,"kimlik");
 assert.equal((await simulateReservedDossierQuote({...response,dossier:{...dossier,originalNationality:"UNKNOWN"}})).reason,"fixture_nationality_unmapped");
 for(const fault of ["unresolved_lookup","identity_mismatch","readback_mismatch"])assert.equal((await simulateReservedDossierQuote(response,{scenario:"existing",fault})).reason,"preparation_rejected");
 assert.equal((await simulateReservedDossierQuote(response,{fault:"period_mismatch"})).reason,"period_mismatch");
 assert.equal((await simulateReservedDossierQuote(response,{fault:"unknown_cheaper_offer"})).reason,"unresolved_competitive_offer");
 assert.equal((await simulateReservedDossierQuote(response,{maxCents:100})).reason,"simulated_cost_limit");
 assert.equal((await simulateReservedDossierQuote(response,{balanceCents:100})).reason,"simulated_insufficient_credit");
 assert.equal((await simulateReservedDossierQuote({...response,canPurchase:true})).reason,"invalid_local_dossier_response");
});
