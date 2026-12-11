import {createServer} from "node:http";
import {lstat} from "node:fs/promises";
import {validWorkerSecret} from "./worker-status-contract.mjs";
import {probeWorkerStatus} from "./worker-status-client.mjs";
import {readPilotJournal} from "./pilot-journal.mjs";

const allowedStates=new Set(["starting","preview_idle","preview_stopped","manual_review_required","bridge_unavailable","unexpected_gate_open","heartbeat_stale","alert_journal_unavailable"]);
const snapshot=(state)=>({protocol:"if-auto-monitor-v1",mode:"local_preview_only",state,monitorResponsive:true,operationalWorkerReady:false,canClaim:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false});
export function validateMonitorConfiguration({baseUrl,secret,port=0,intervalMs=15000,staleMs=45000}={}){
 let u;
 try{u=new URL(baseUrl);}catch{throw Error("invalid_monitor_configuration");}
 if(u.protocol!=="http:"||u.hostname!=="127.0.0.1"||!u.port||u.pathname!=="/"||u.username||u.password||u.search||u.hash||!validWorkerSecret(secret)||!Number.isInteger(port)||port<0||port>65535||!Number.isInteger(intervalMs)||intervalMs<1000||intervalMs>60000||!Number.isInteger(staleMs)||staleMs<intervalMs*2||staleMs>300000)throw Error("invalid_monitor_configuration");
 return {baseUrl:u.origin,port,intervalMs,staleMs};
}
export async function inspectPilotState(dir){
 try{await lstat(dir);}catch(e){return e?.code==="ENOENT"?"absent":"manual_review_required";}
 const journal=await readPilotJournal(dir);
 return journal.status==="preview_stopped"?"preview_stopped":"manual_review_required";
}
export async function startPreviewMonitor({baseUrl,secret,journalDir,port=0,intervalMs=15000,staleMs=45000,now=Date.now,onTransition=()=>{},onObservation=async()=>{}}={}){
 const cfg=validateMonitorConfiguration({baseUrl,secret,port,intervalMs,staleMs});
 if(typeof journalDir!=="string"||!journalDir)throw Error("invalid_monitor_configuration");
 let last="starting",observedAt=null,polling=null,closed=false,timer;
 const current=()=>{
  const age=observedAt===null?null:now()-observedAt;
  return snapshot(age!==null&&(!Number.isFinite(age)||age<0||age>cfg.staleMs)?"heartbeat_stale":last);
 };
 const setState=async state=>{
  if(!allowedStates.has(state))state="bridge_unavailable";
  try{await onObservation(state);}catch{state="alert_journal_unavailable";}
  const changed=state!==last;
  last=state;observedAt=now();
  if(changed){try{onTransition(snapshot(state));}catch{/* Do not interrupt monitoring. */}}
 };
 const poll=()=>{
  if(closed)return Promise.resolve(current());
  if(polling)return polling;
  polling=(async()=>{
   try{
    const pilot=await inspectPilotState(journalDir);
    // Never hide an interrupted pilot behind a healthy network status.
    if(pilot==="manual_review_required"){await setState(pilot);return current();}
    const bridge=await probeWorkerStatus({baseUrl:cfg.baseUrl,secret,allowLoopback:true});
    if(bridge.status!=="connected_status_only"){await setState("bridge_unavailable");return current();}
    if(bridge.enabled!==false){await setState("unexpected_gate_open");return current();}
    if(current().state==="heartbeat_stale")await setState("heartbeat_stale");
    await setState(pilot==="preview_stopped"?"preview_stopped":"preview_idle");
    return current();
   }catch{await setState("bridge_unavailable");return current();}
   finally{polling=null;}
  })();
  return polling;
 };
 const server=createServer((req,res)=>{
  const state=current();
  const body=req.method!=="GET"?{error:"method_not_allowed"}:req.url!=="/healthz"?{error:"not_found"}:state;
  const ok=state.state==="preview_idle"||state.state==="preview_stopped";
  res.writeHead(req.method!=="GET"?405:req.url!=="/healthz"?404:ok?200:503,{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Connection":"close"});
  res.end(JSON.stringify(body));
 });
 server.requestTimeout=5000;server.headersTimeout=5000;server.maxHeadersCount=20;
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(cfg.port,"127.0.0.1",resolve);});
 timer=setInterval(()=>{void poll();},cfg.intervalMs);
 void poll();
 return Object.freeze({port:server.address().port,poll,current,async close(){
  closed=true;clearInterval(timer);await polling;
  await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
 }});
}
