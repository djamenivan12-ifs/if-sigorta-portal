import {validWorkerSecret,PROTOCOL} from "./worker-status-contract.mjs";
import {simulateReservedDossierQuote} from "./simulate-dossier-quote.mjs";
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
// One explicit run against the isolated development bridge. No external
// traffic, no retries, no real quote/issuance, no credentials in diagnostics.
export async function runLocalQuoteJob({baseUrl,secret,scenario="new",fetcher=fetch}={}){
 const report=(status,extra={})=>({environment:"isolated_local_worker",status,...extra,purchasePerformed:false,providerContacted:false,uploaded:false,automaticFinalizationAllowed:false});
 let root;
 try{root=new URL(baseUrl);if(root.protocol!=="http:"||root.hostname!=="127.0.0.1"||!root.port||root.pathname!=="/"||root.username||root.password||root.search||root.hash||!validWorkerSecret(secret)||!["new","existing"].includes(scenario))throw Error("invalid");}catch{return report("blocked",{reason:"invalid_local_configuration"});}
 let claimAttempted=false,held=false;
 const request=async(path,body)=>{
  const r=await fetcher(new URL(path,root),{method:body?"POST":"GET",headers:{Authorization:"Bearer "+secret,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!r.ok)return {http:r.status};
  const text=await r.text();if(text.length>8192)throw Error("oversize");
  return {http:r.status,data:JSON.parse(text)};
 };
 try{
  const q=await request("/api/if-auto/queue");
  const v=q.data;
  if(q.http!==200||v?.protocol!==PROTOCOL||v.mode!=="queue_preview"||v.canClaim!==false||v.canPurchase!==false||v.canUpload!==false||!Number.isSafeInteger(v.revision)||v.revision<0)return report("blocked",{reason:"queue_unavailable"});
  if(["queue_empty","gate_closed","gate_changed"].includes(v.reason)&&v.candidate===null)return report("idle",{reason:v.reason});
  if(v.reason!=="candidate_visible"||!uuid(v.candidate?.jobId)||!uuid(v.candidate?.requestId))return report("blocked",{reason:"invalid_queue_candidate"});
  const expected={jobId:v.candidate.jobId,requestId:v.candidate.requestId,revision:v.revision};
  claimAttempted=true;
  const c=await request("/api/if-auto/local-claim",expected);
  if(c.http===409)return report("idle",{reason:"candidate_unavailable"});
  const r=c.data?.reservation;
  if(c.http!==200||c.data?.protocol!==PROTOCOL||c.data.mode!=="local_test_reservation"||c.data.canPurchase!==false||c.data.canUpload!==false||r?.jobId!==expected.jobId||r.requestId!==expected.requestId||r.agentCode!=="if_auto"||!uuid(r.leaseToken))return report("blocked",{reason:"claim_outcome_uncertain",manualReviewRequired:true,retryAllowed:false});
  held=true;
  const p=await request("/api/if-auto/local-dossier",{...expected,leaseToken:r.leaseToken});
  if(p.http!==200)return report("blocked",{reason:"reserved_dossier_unavailable",reservationRetained:true,manualReviewRequired:true,retryAllowed:false});
  const result=await simulateReservedDossierQuote(p.data,{scenario});
  if(result.status!=="synthetic_quote_candidate")return report("blocked",{reason:result.reason,reservationRetained:true,manualReviewRequired:true,retryAllowed:false});
  return report("synthetic_quote_ready",{reservationRetained:true,lookupMode:result.lookupMode,durationYears:result.durationYears,candidate:result.candidate,financialInputsVerified:false});
 }catch{return report("blocked",{reason:claimAttempted?"reserved_or_uncertain":"connection_failed",reservationRetained:held,manualReviewRequired:claimAttempted,retryAllowed:false});}
}
