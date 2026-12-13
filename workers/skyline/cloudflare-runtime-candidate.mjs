// Candidate only. Never deployed by CI. No live provider capability.
// Reuses the tested fixed staging synthetic job, not the production queue.
import {handle,runSyntheticCycle} from "./cloudflare-synthetic-scheduler.mjs";
import {safeCycleReceipt,reviewBrowserBudget} from "./runtime-telemetry.mjs";
import {beginSyntheticCycle,finishSyntheticCycle} from "./synthetic-runtime-lock.mjs";
import {reviewAcquisition} from "./browser-acquisition-preview.mjs";
const cron=new Set(["*/15 * * * *","0,15,30,45 * * * *","0/15 * * * *"]);
const reply=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export async function candidateFetch(request,env){
 const u=new URL(request.url);
 // Deliberately no HTTP browser execution, claim, upload or purchase route.
 if(request.method!=="GET"||u.search||!["/version","/staging-status"].includes(u.pathname))return reply(404,{error:"not_found"});
 return handle(request,env);
}
export async function candidateScheduled(controller,env,{run=runSyntheticCycle,readBudget,readAcquisition,storage,clock=Date.now,makeId=()=>crypto.randomUUID(),emit=row=>console.log(JSON.stringify(row))}={}){
 controller.noRetry?.();
 const stop=reason=>{emit({event:"if_auto_candidate_hold",reason,syntheticOnly:true});return {status:"held",reason};};
 if(!cron.has(String(controller.cron??"").trim().replace(/\s+/g," "))||env.IF_AUTO_RUNTIME_MODE!=="synthetic-only"||env.IF_AUTO_SYNTHETIC_JOB_MODE!=="synthetic-only")return stop("runtime_disabled");
 // Never trust a static environment variable as account-wide usage.
 // No authenticated usage reader exists yet; default deployment stays held.
 if(typeof readBudget!=="function")return stop("usage_reader_unavailable");
 let budget;
 try{
  const measurement=await readBudget();
  const age=clock()-measurement?.observedAt;
  if(!Number.isFinite(age)||age<0||age>30000)return stop("usage_stale");
  budget=reviewBrowserBudget(measurement);
 }catch{return stop("usage_unavailable");}
 if(budget.status!=="within_budget")return stop(budget.status);
 if(typeof readAcquisition!=="function")return stop("acquisition_reader_unavailable");
 try{const a=reviewAcquisition(await readAcquisition());if(a.status!=="available")return stop(a.reason);}catch{return stop("limits_unverified");}
 const started=clock(),id="fixture-"+makeId();
 // The current scheduled slot is derived from the trusted clock; require
 // the controller's original timestamp to match it to reject delayed replay.
 const slot=Math.floor(started/900000);
 if(!Number.isSafeInteger(controller.scheduledTime)||Math.floor(controller.scheduledTime/900000)!==slot||controller.scheduledTime>started)return stop("scheduled_slot_unverified");
 const lock=await beginSyntheticCycle(storage,{id,now:started,slot});
 if(lock.status!=="acquired")return stop(lock.reason);
 // Recheck account availability and budget freshness under the lock.
 // No release on uncertainty, even when the browser was not launched.
 try{
  const a=reviewAcquisition(await readAcquisition()),m=await readBudget(),age=clock()-m?.observedAt;
  if(a.status!=="available"||!Number.isFinite(age)||age<0||age>30000||reviewBrowserBudget(m).status!=="within_budget")return stop("locked_preflight_changed");
 }catch{return stop("locked_preflight_unavailable");}
 let report;
 try{report=await run(env);}catch{return stop("cycle_outcome_uncertain");}
 const finished=clock(),receipt=safeCycleReceipt(id,started,finished,report);
 if(!receipt)return stop("cycle_receipt_invalid");
 emit({event:"if_auto_synthetic_receipt",receipt});
 const completion=await finishSyntheticCycle(storage,{id,now:finished,receipt});
 if(completion.status!=="closed")return stop(completion.reason);
 return {status:receipt.status,manualReviewRequired:receipt.manualReviewRequired};
}
export default {fetch:candidateFetch,scheduled:(controller,env)=>candidateScheduled(controller,env)};
