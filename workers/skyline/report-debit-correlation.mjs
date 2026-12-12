// Correlation of normalized synthetic report records only. A minute-level
// credit statement cannot independently identify a policy-specific debit.
// Never substitute a generated correlation key for a provider transaction ID.
const money=v=>Number.isSafeInteger(v)&&Math.abs(v)<=999999999999;
const positive=v=>money(v)&&v>0;
const nonnegative=v=>money(v)&&v>=0;
const exact=(v)=>typeof v==="string"&&v.length>0&&v.length<=200&&v===v.trim()&&!/[\u0000-\u001f\u007f]/u.test(v);
const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/u.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
// Report timestamps are local Istanbul wall-clock values (no implicit UTC
// conversion). Compare only within a bounded, explicitly declared window.
const stamp=(v,seconds)=>typeof v==="string"&&(seconds?/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/u:/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/u).test(v)&&date(v.slice(0,10));
const ms=v=>Date.parse(v+(v.length===16?":00":"")+"+03:00");
const base={mode:"synthetic_report_correlation",providerContacted:false,purchasePerformed:false,debitVerified:false,independentReferenceVerified:false,automaticFinalizationAllowed:false,automaticRetryAllowed:false};
const blocked=reason=>({...base,status:"blocked",reason});
export function correlateReportDebit(expected,evidence){
 if(expected?.environment!=="isolated_accounting_fixture"||evidence?.environment!=="synthetic_provider_memory")return blocked("fixture_only");
 if(!positive(expected.costCents)||!nonnegative(expected.balanceBeforeCents)||expected.balanceBeforeCents<expected.costCents||
 !["policyNumber","insuredName","documentId","companyProduct","account"].every(k=>exact(expected[k]))||
 !date(expected.startDate)||!date(expected.endDate)||expected.endDate<=expected.startDate||
 !stamp(expected.windowStart,true)||!stamp(expected.windowEnd,true))return blocked("invalid_expected_intent");
 const start=ms(expected.windowStart),end=ms(expected.windowEnd);
 if(end<=start||end-start>15*60*1000)return blocked("invalid_window");
 const {credit,policies}=evidence;
 // Completeness flags are fixture assumptions, never evidence of live completeness.
 if(evidence.timeZone!=="Europe/Istanbul"||credit?.complete!==true||policies?.complete!==true||
 credit.account!==expected.account||policies.account!==expected.account||
 credit.windowStart!==expected.windowStart||credit.windowEnd!==expected.windowEnd||
 policies.windowStart!==expected.windowStart||policies.windowEnd!==expected.windowEnd||
 !Array.isArray(credit.rows)||!Array.isArray(policies.rows)||credit.rows.length>1000||policies.rows.length>1000)return blocked("incomplete_or_wrong_scope");
 if(credit.openingCents!==expected.balanceBeforeCents||!nonnegative(credit.closingCents)||credit.closingCents!==credit.openingCents-expected.costCents)return blocked("balance_mismatch");
 // No other activity is permitted within the interval. No filtering out
 // inconvenient rows by amount, type, policy or user.
 if(credit.rows.length!==1||policies.rows.length!==1)return blocked("ambiguous_or_missing_activity");
 const d=credit.rows[0],p=policies.rows[0];
 if(!d||!p||!stamp(d.minute,false)||!stamp(p.timestamp,true))return blocked("invalid_report_timestamp");
 // The full minute represented by a credit row must be within the observed
 // interval. A partially covered minute cannot disambiguate an earlier debit.
 const debitMinute=ms(d.minute),issued=ms(p.timestamp);
 if(debitMinute<start||debitMinute+60000>end||issued<start||issued>=end||p.timestamp.slice(0,16)!==d.minute)return blocked("time_mismatch_or_partial_minute");
 if(d.kind!=="Düşüm"||d.description!=="Poliçe satın alma talebi - tahsilat"||d.account!==expected.account||
 d.amountCents!==-expected.costCents||d.balanceCents!==credit.closingCents)return blocked("credit_row_mismatch");
 if(p.account!==expected.account||p.policyNumber!==expected.policyNumber||p.insuredName!==expected.insuredName||p.documentId!==expected.documentId||
 p.companyProduct!==expected.companyProduct||p.productType!=="Yabancı Sağlık"||p.status!=="Aktif"||p.paymentMode!=="Kredi"||
 p.startDate!==expected.startDate||p.endDate!==expected.endDate||p.collectedCents!==expected.costCents||p.receivableDebitCents!==expected.costCents)return blocked("policy_row_mismatch");
 return {...base,status:"unique_correlation_pending_independent_review",amountCents:expected.costCents,balanceBeforeCents:credit.openingCents,balanceAfterCents:credit.closingCents,matchedCreditRows:1,matchedPolicyRows:1,independentReferenceAvailable:false};
}
