import {reviewConfirmation} from "./confirmation-review.mjs";
// This function deliberately accepts synthetic evidence only. No provider
// network calls, click capability, database writes or live proof verification.
export function reconcileSyntheticDebit(intent,expected,evidence){
 const blocked=reason=>({status:"blocked",reason,authorizationGranted:false,purchasePerformed:false,providerContacted:false});
 if(intent?.environment!=="isolated_accounting_fixture"||intent.state!=="uncertain"||intent.companyCode!=="skyline"||!Number.isSafeInteger(intent.costCents)||intent.costCents<=0)return blocked("invalid_intent");
 if(evidence?.environment!=="synthetic_provider_memory"||evidence.purchasePerformed!==false||evidence.providerContacted!==false)return blocked("invalid_fixture_evidence");
 if(expected?.cents!==intent.costCents)return blocked("intent_confirmation_mismatch");
 const review=reviewConfirmation(evidence.confirmationMessage,expected);
 if(review.status!=="matched_fixture")return blocked("confirmation_mismatch");
 if(![evidence.creditBeforeCents,evidence.creditAfterCents,evidence.debitCents].every(v=>Number.isSafeInteger(v)&&v>=0)||evidence.debitCents!==intent.costCents||evidence.creditBeforeCents-evidence.creditAfterCents!==intent.costCents)return blocked("debit_mismatch");
 if(typeof evidence.debitReference!=="string"||!/^TEST-DEBIT-[A-Z0-9-]{1,80}$/u.test(evidence.debitReference)||evidence.referenceSource!=="synthetic_debit_transaction")return blocked("missing_independent_debit_reference");
 return {status:"synthetic_debit_matched",confirmedCostCents:intent.costCents,reference:evidence.debitReference,authorizationGranted:false,purchasePerformed:false,providerContacted:false,liveEvidenceVerified:false};
}
