import test from "node:test";
import assert from "node:assert/strict";
import {reconcileSyntheticDebit} from "./synthetic-debit-review.mjs";
import {expected,message} from "./confirmation-fixture.mjs";
const intent={environment:"isolated_accounting_fixture",state:"uncertain",companyCode:"skyline",costCents:41400};
const evidence={environment:"synthetic_provider_memory",purchasePerformed:false,providerContacted:false,confirmationMessage:message,creditBeforeCents:208172,creditAfterCents:166772,debitCents:41400,debitReference:"TEST-DEBIT-1",referenceSource:"synthetic_debit_transaction"};
test("matching confirmation and independent synthetic debit evidence",()=>{
 const result=reconcileSyntheticDebit(intent,expected,evidence);
 assert.equal(result.status,"synthetic_debit_matched");assert.equal(result.confirmedCostCents,41400);assert.equal(result.liveEvidenceVerified,false);assert.equal(result.authorizationGranted,false);assert.equal(result.purchasePerformed,false);
});
test("reject mismatched confirmation, incorrect debit, ambiguous reference or real evidence",()=>{
 for(const [change,reason] of [[{confirmationMessage:message.replace("414,00","415,00")},"confirmation_mismatch"],[{creditAfterCents:166771},"debit_mismatch"],[{debitCents:41500},"debit_mismatch"],[{referenceSource:"policy_number"},"missing_independent_debit_reference"],[{debitReference:""},"missing_independent_debit_reference"],[{providerContacted:true},"invalid_fixture_evidence"]])assert.equal(reconcileSyntheticDebit(intent,expected,{...evidence,...change}).reason,reason);
 assert.equal(reconcileSyntheticDebit({...intent,state:"verified"},expected,evidence).reason,"invalid_intent");
 assert.equal(reconcileSyntheticDebit(intent,{...expected,cents:41500},evidence).reason,"intent_confirmation_mismatch");
});
