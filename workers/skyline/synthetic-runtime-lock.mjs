// Persistent, synthetic-only coordinator. No customer/job IDs, secrets,
// provider calls, automatic retry, expiry-based release or reset endpoint.
// Storage must implement serialized atomic transactions (e.g. Durable Object).
const KEY="synthetic-runtime-lock-v1",COOLDOWN=20000;
const validTime=n=>Number.isSafeInteger(n)&&n>=0;
const validId=id=>typeof id==="string"&&/^fixture-[a-z0-9-]{1,80}$/.test(id);
const result=(status,reason)=>({status,reason,syntheticOnly:true,automaticRetryAllowed:false,canPurchase:false});
function validState(s){return s&&["running","closed"].includes(s.state)&&validId(s.id)&&validTime(s.startedAt)&&validTime(s.slot)&&Math.floor(s.startedAt/900000)===s.slot&&(s.state==="running"||validTime(s.finishedAt)&&s.finishedAt>=s.startedAt);}
export async function beginSyntheticCycle(storage,{id,now,slot}={}){
 if(!validId(id)||!validTime(now)||!validTime(slot)||Math.floor(now/900000)!==slot||typeof storage?.transaction!=="function")return result("held","invalid_lock_context");
 try{return await storage.transaction(async tx=>{
  const s=await tx.get(KEY);
  if(s!==undefined){
   if(!validState(s))return result("held","lock_state_invalid");
   if(s.state==="running")return result("held","previous_cycle_unresolved");
   if(now<s.finishedAt||slot<=s.slot||id===s.id)return result("held","duplicate_or_stale_cycle");
   if(now-s.finishedAt<COOLDOWN)return result("held","browser_cooldown");
  }
  await tx.put(KEY,{state:"running",id,startedAt:now,slot});
  return result("acquired","exclusive_synthetic_cycle");
 });}catch{return result("held","lock_unavailable");}
}
export async function finishSyntheticCycle(storage,{id,now,receipt}={}){
 if(!validId(id)||!validTime(now)||typeof storage?.transaction!=="function")return result("held","invalid_lock_context");
 // Unknown/failed outcomes remain held permanently for review. A time
 // interval is NOT proof of closure; no automatic unlock after a crash.
 if(!receipt||receipt.invocationId!==id||receipt.syntheticOnly!==true||receipt.manualReviewRequired!==false||!["passed","idle"].includes(receipt.status)||typeof receipt.browserAttempted!=="boolean"||(receipt.status==="passed"&&(!receipt.browserAttempted||!Number.isSafeInteger(receipt.browserMs)||receipt.browserMs<0))||(receipt.status==="idle"&&(receipt.browserAttempted||receipt.browserMs!==null)))return result("held","outcome_requires_review");
 try{return await storage.transaction(async tx=>{
  const s=await tx.get(KEY);
  if(!validState(s)||s.state!=="running"||s.id!==id||s.startedAt!==receipt.startedAt||now<s.startedAt||now-s.startedAt!==receipt.elapsedMs)return result("held","lock_owner_or_receipt_mismatch");
  await tx.put(KEY,{...s,state:"closed",finishedAt:now});
  return result("closed","verified_synthetic_receipt");
 });}catch{return result("held","lock_finish_unavailable");}
}

 // Read-only status; never releases a lock or returns invocation identifiers.
export async function inspectSyntheticRuntimeLock(storage){
 const base={syntheticOnly:true,canPurchase:false,automaticRetryAllowed:false};
 try{const s=await storage.get(KEY);return {...base,state:s===undefined?"unused":validState(s)?s.state:"unknown"};}catch{return {...base,state:"unknown"};}
}
