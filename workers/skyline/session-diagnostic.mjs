import {classifySessionObservation} from "./session-observation.mjs";
// Read-only diagnostics. Never copy, restore, disclose or persist tokens.
const allowedCount=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000?v:null;
export function summarizeStorageCounts(value){
 return Object.fromEntries(["secureCookies","nonSecureCookies","localStorageEntries","sessionStorageEntries","indexedDbDatabases"].map(k=>[k,allowedCount(value?.[k])]));
}
export async function diagnoseSession({observeInitial,readCounts,reloadAndObserve,newTabAndObserve}={}){
 const result=(status,reason,extra={})=>({mode:"local_session_diagnostic",status,reason,...extra,sessionCopied:false,sessionPersistedToDisk:false,automaticLoginPerformed:false,purchasePerformed:false,creditRequestPerformed:false,canPurchase:false,canUpload:false});
 let storage,reloadState,phase="initial_observation";
 try{
  const initial=classifySessionObservation(await observeInitial()).state;
  if(initial!=="authenticated")return result("blocked","initial_"+initial);
  phase="storage_counts";
  storage=summarizeStorageCounts(await readCounts());
  phase="same_tab_reload";
  reloadState=classifySessionObservation(await reloadAndObserve()).state;
  if(reloadState!=="authenticated")return result("observed","same_tab_"+reloadState,{storage,reloadState,newTabState:"not_tested"});
  phase="new_tab_observation";
  const newTabState=classifySessionObservation(await newTabAndObserve()).state;
  return result("observed","same_context_checked",{storage,reloadState,newTabState});
 }catch{return result("blocked","diagnostic_unavailable",{phase,...(storage?{storage}:{}),reloadState:reloadState??"not_verified",newTabState:"not_tested"});}
}
