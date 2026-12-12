// Local supervised read-only rehearsal. No credentials, no persistent file,
// no customer data, no quote, no purchase, no automated login.
import {classifySessionObservation} from "./session-observation.mjs";
const origin="https://skylinegroupsigorta.com", host="skylinegroupsigorta.com";
const safe=(status,reason,extra={})=>({mode:"local_session_rehearsal",status,reason,...extra,sessionPersistedToDisk:false,automaticLoginPerformed:false,purchasePerformed:false,creditRequestPerformed:false,canPurchase:false,canUpload:false});
export function scopeSessionState(state){
 if(!state||!Array.isArray(state.cookies)||!Array.isArray(state.origins))throw Error("invalid_session_state");
 // Never carry third-party cookies, foreign origins, or extra root fields.
 const cookies=state.cookies.filter(c=>c&&typeof c.domain==="string"&&[host,"."+host].includes(c.domain.toLowerCase())&&c.secure===true);
 const origins=state.origins.filter(o=>o&&o.origin===origin).map(o=>({origin,localStorage:o.localStorage}));
 if(origins.length>1||origins.some(o=>!Array.isArray(o.localStorage)))throw Error("invalid_origin_state");
 if(cookies.length===0&&!origins.some(o=>o.localStorage.length>0))throw Error("empty_session_state");
 return {cookies,origins};
}
export async function rehearseSession({first,openFresh,observe}={}){
 let second,state;
 try{
  if(!first||typeof openFresh!=="function"||typeof observe!=="function")return safe("blocked","invalid_rehearsal");
  const initial=classifySessionObservation(await observe(first));
  if(initial.state!=="authenticated")return safe("blocked","initial_"+initial.state);
  state=scopeSessionState(await first.storageState());
  await first.close();
  first=null;
  // Exactly one new isolated context; never retry a provider action.
  second=await openFresh(state);
  const restored=classifySessionObservation(await observe(second));
  if(restored.state!=="authenticated")return safe("blocked","restored_"+restored.state,{initialSessionObserved:true,restoreAttempted:true,sessionRestored:false});
  return safe("passed","authenticated_marker_reobserved",{initialSessionObserved:true,restoreAttempted:true,sessionRestored:true});
 }catch{return safe("blocked","session_rehearsal_unavailable",{sessionRestored:false});}
 finally{
  state=null;
  try{await second?.close();}catch{}
  try{await first?.close();}catch{}
 }
}
