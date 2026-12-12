// Pure, portable telemetry for synthetic/preview cycles only.
// No external calls, customer details, session IDs, or raw provider errors.
const statuses=new Set(["passed","idle","failed","blocked"]);
const reasons=new Set(["synthetic_job_disabled","gate_unverified","claim_uncertain_or_unavailable","gate_changed_or_unverified","finish_uncertain","preflight_unavailable","claim_unavailable","browser_unavailable","postflight_unavailable","finish_unavailable"]);
const validInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const dayFormat=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"});
export function localDay(timestamp){
 if(!validInt(timestamp,0,8640000000000000))return null;
 try{const parts=Object.fromEntries(dayFormat.formatToParts(timestamp).map(p=>[p.type,p.value]));return parts.year+"-"+parts.month+"-"+parts.day;}catch{return null;}
}
// Invocation IDs must come from the trusted runtime, not from dossier data.
// An ID is retained for deduplication only and never appears in the report.
export function safeCycleReceipt(invocationId,startedAt,finishedAt,report){
 if(typeof invocationId!=="string"||!/^fixture-[a-z0-9-]{1,80}$/u.test(invocationId)||!localDay(startedAt)||!validInt(finishedAt,startedAt,startedAt+300000)||!report||!statuses.has(report.status)||report.syntheticOnly!==true||report.providerContacted!==false||report.purchasePerformed!==false||report.productionTouched!==false||report.automaticRetry!==false||typeof report.browserAttempted!=="boolean")return null;
 const elapsedMs=finishedAt-startedAt;
 const browserMs=report.browserAttempted&&validInt(report.browserMs,0,300000)?report.browserMs:null;
 return Object.freeze({invocationId,startedAt,elapsedMs,status:report.status,browserAttempted:report.browserAttempted,browserMs,manualReviewRequired:report.manualReviewRequired===true,reason:reasons.has(report.reason)?report.reason:null,syntheticOnly:true});
}
export function summarizeSyntheticDay(receipts,day){
 if(!Array.isArray(receipts)||receipts.length>10000||typeof day!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(day))throw Error("invalid_report_input");
 const seen=new Map();let duplicateCount=0,conflictCount=0,invalidCount=0;
 for(const row of receipts){
  // Reconstruct allowlisted fields; never spread untrusted input into output.
  if(!row||row.syntheticOnly!==true||!validInt(row.elapsedMs,0,300000)||!statuses.has(row.status)||typeof row.browserAttempted!=="boolean"||!(row.browserMs===null||row.browserAttempted&&validInt(row.browserMs,0,300000))||typeof row.manualReviewRequired!=="boolean"||!(row.reason===null||reasons.has(row.reason))||!localDay(row.startedAt)||typeof row.invocationId!=="string"||!/^fixture-[a-z0-9-]{1,80}$/u.test(row.invocationId)){invalidCount++;continue;}
  const item={startedAt:row.startedAt,elapsedMs:row.elapsedMs,status:row.status,browserAttempted:row.browserAttempted,browserMs:row.browserMs,manualReviewRequired:row.manualReviewRequired,reason:row.reason};
  const prev=seen.get(row.invocationId);
  if(prev){if(prev.conflict||JSON.stringify(prev.item)!==JSON.stringify(item)){if(!prev.conflict)conflictCount++;prev.conflict=true;}else duplicateCount++;continue;}
  seen.set(row.invocationId,{item,conflict:false});
 }
 const counts={passed:0,idle:0,failed:0,blocked:0};let browserAttempts=0,browserMsKnown=0,unknownBrowserUsage=0,manualReviews=0,elapsedMs=0;const incidentCounts={};
 for(const {item:r,conflict} of seen.values()){
  if(conflict||localDay(r.startedAt)!==day)continue;
  counts[r.status]++;elapsedMs+=r.elapsedMs;
  if(r.browserAttempted){browserAttempts++;if(r.browserMs===null)unknownBrowserUsage++;else browserMsKnown+=r.browserMs;}
  if(r.manualReviewRequired)manualReviews++;
  if(r.reason)incidentCounts[r.reason]=(incidentCounts[r.reason]??0)+1;
 }
 const total=Object.values(counts).reduce((a,b)=>a+b,0),completed=counts.passed+counts.failed;
 return {mode:"synthetic_daily_report",day,timeZone:"Europe/Istanbul",total,counts,manualReviews,browserAttempts,browserMsKnown,unknownBrowserUsage,averageElapsedMs:total?Math.round(elapsedMs/total):null,terminalSuccessRate:completed?counts.passed/completed:null,duplicateCount,conflictCount,invalidCount,incidentCounts,completeUsageKnown:unknownBrowserUsage===0&&conflictCount===0&&invalidCount===0,realPoliciesIssued:0};
}
// The caller supplies an explicitly reviewed budget and independently
// measured provider usage. Local receipts alone are NOT a quota meter.
export function reviewBrowserBudget({usedMs,limitMs,expectedNextMs,reserveMs=0,usageVerified=false}={}){
 const base={mode:"budget_preview",purchaseAuthorized:false,billingChanged:false};
 if(usageVerified!==true||![usedMs,limitMs,expectedNextMs,reserveMs].every(n=>validInt(n,0,86400000000))||limitMs===0||expectedNextMs===0)return {...base,status:"unknown_usage_or_budget"};
 const remainingMs=Math.max(0,limitMs-usedMs);
 return {...base,status:expectedNextMs+reserveMs<=remainingMs?"within_budget":"budget_hold",remainingMs};
}
