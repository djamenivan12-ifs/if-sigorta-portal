import {simulateSelection} from "./simulate-selection.mjs";
// Read-only candidate evaluation using an observed dashboard balance, not a ledger verification.
export function previewWithObservedCredit(preparation,quote,limits,credit,now=Date.now()){
 const base={mode:"observed_credit_preview",purchasePerformed:false,creditRequestPerformed:false,financialInputsVerified:false,eligibilityVerified:false};
 const blocked=reason=>({...base,status:"blocked",reason,candidate:null});
 if(!limits||limits.mode!=="simulation")return blocked("invalid_preview_configuration");
 const timestamp=Date.parse(credit?.observedAt??"");
 if(credit?.status!=="observed"||credit.source!=="Mevcut krediniz"||credit.creditRequestPerformed!==false||credit.purchasePerformed!==false||!Number.isSafeInteger(credit.balanceCents)||credit.balanceCents<0||!Number.isFinite(now)||!Number.isFinite(timestamp)||timestamp>now||now-timestamp>30000)return blocked("missing_or_stale_dashboard_credit");
 const result=simulateSelection(preparation,quote,{...limits,balanceCents:credit.balanceCents});
 return {...result,...base,creditSource:"skyline_dashboard",observedBalanceCents:credit.balanceCents,observedAt:credit.observedAt,simulatedMaxCents:limits.maxCents??null,projectedRemainingCents:result.candidate?credit.balanceCents-result.candidate.cents:null,...(result.reason==="simulated_insufficient_credit"?{reason:"observed_credit_insufficient"}:{})};
}
