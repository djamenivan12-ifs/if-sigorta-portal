import {timingSafeEqual} from "node:crypto";
import {DOSSIER_KEYS,isLocalDossierPayload} from "./dossier-payload.mjs";
// Transport contract only; deliberately no database or mutation dependency.
// A future Next route can bind an internal server-side status reader.
export const PROTOCOL="if-auto-preview-v1";
export function validWorkerSecret(secret){return typeof secret==="string"&&/^[a-f0-9]{64}$/u.test(secret);}
const reply=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export async function workerStatusResponse(request,{secret,readStatus}={}){
 if(!validWorkerSecret(secret))return reply(503,{error:"unavailable"});
 const provided=Buffer.from(request.headers.get("authorization")??"");
 const expected=Buffer.from("Bearer "+secret);
 if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return reply(401,{error:"unauthorized"});
 if(request.method!=="GET")return reply(405,{error:"method_not_allowed"});
 const u=new URL(request.url);
 if(u.pathname!=="/api/if-auto/status"||u.search)return reply(404,{error:"not_found"});
 try{
  const value=await readStatus();
  if(typeof value?.enabled!=="boolean"||typeof value?.workerReady!=="boolean"||!Number.isSafeInteger(value?.revision)||value.revision<0)return reply(503,{error:"unavailable"});
  // Never expose dossier identifiers, credentials, customers, or reservation tokens.
  // The current protocol cannot reserve, purchase, upload, finalize or mutate.
  return reply(200,{protocol:PROTOCOL,mode:"status_only",enabled:value.enabled,workerReady:false,revision:value.revision,canClaim:false,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"unavailable"});}
}

// Separate local read-only queue preview. Never reserve on a GET.
export async function workerQueueResponse(request,{secret,readQueue}={}){
 if(!validWorkerSecret(secret))return reply(503,{error:"unavailable"});
 const provided=Buffer.from(request.headers.get("authorization")??"");
 const expected=Buffer.from("Bearer "+secret);
 if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return reply(401,{error:"unauthorized"});
 if(request.method!=="GET")return reply(405,{error:"method_not_allowed"});
 const u=new URL(request.url);
 if(u.pathname!=="/api/if-auto/queue"||u.search)return reply(404,{error:"not_found"});
 try{
  const data=await readQueue();
  const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
  if(!Number.isSafeInteger(data?.revision)||data.revision<0||!["gate_closed","gate_changed","queue_empty","candidate_visible"].includes(data.reason))throw Error("invalid_queue");
  const c=data.candidate;
  if(data.reason==="candidate_visible"?(!uuid(c?.jobId)||!uuid(c?.requestId)):c!==null)throw Error("invalid_candidate");
  return reply(200,{protocol:PROTOCOL,mode:"queue_preview",revision:data.revision,reason:data.reason,candidate:c?{jobId:c.jobId,requestId:c.requestId}:null,canClaim:false,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"unavailable"});}
}

// This contract is exercised only by the disposable local fixture.
// It is not an operational claim or permission to issue an insurance policy.
export async function workerLocalClaimResponse(request,{secret,reserve}={}){
 if(!validWorkerSecret(secret))return reply(503,{error:"unavailable"});
 const provided=Buffer.from(request.headers.get("authorization")??"");
 const expected=Buffer.from("Bearer "+secret);
 if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return reply(401,{error:"unauthorized"});
 if(request.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const u=new URL(request.url);
 if(u.pathname!=="/api/if-auto/local-claim"||u.search)return reply(404,{error:"not_found"});
 if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return reply(415,{error:"unsupported_content_type"});
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
 let body;
 try{
  const stream=request.body?.getReader();
  if(!stream)throw Error("missing");
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;if(size>1024){await stream.cancel();throw Error("oversize");}chunks.push(value);}}finally{stream.releaseLock();}
  body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }catch{return reply(400,{error:"invalid_request"});}
 if(!body||Object.keys(body).length!==3||!uuid(body.jobId)||!uuid(body.requestId)||!Number.isSafeInteger(body.revision)||body.revision<0)return reply(400,{error:"invalid_request"});
 try{
  const data=await reserve(body);
  if(data===null)return reply(409,{error:"candidate_unavailable"});
  if(data?.jobId!==body.jobId||data?.requestId!==body.requestId||data.agentCode!=="if_auto"||!uuid(data.leaseToken))throw Error("uncertain");
  return reply(200,{protocol:PROTOCOL,mode:"local_test_reservation",reservation:{jobId:data.jobId,requestId:data.requestId,leaseToken:data.leaseToken,agentCode:"if_auto"},canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"reservation_outcome_uncertain",retryAllowed:false});}
}

// Test-only payload retrieval. Lease proof is in the POST body, never a URL.
export async function workerLocalDossierResponse(request,{secret,readDossier}={}){
 if(!validWorkerSecret(secret))return reply(503,{error:"unavailable"});
 const provided=Buffer.from(request.headers.get("authorization")??"");
 const expected=Buffer.from("Bearer "+secret);
 if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return reply(401,{error:"unauthorized"});
 if(request.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const u=new URL(request.url);
 if(u.pathname!=="/api/if-auto/local-dossier"||u.search)return reply(404,{error:"not_found"});
 if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return reply(415,{error:"unsupported_content_type"});
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
 let body;
 try{
  const stream=request.body?.getReader();if(!stream)throw Error("missing");
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;if(size>1024){await stream.cancel();throw Error("oversize");}chunks.push(value);}}finally{stream.releaseLock();}
  body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }catch{return reply(400,{error:"invalid_request"});}
 if(!body||Object.keys(body).length!==4||![body.jobId,body.requestId,body.leaseToken].every(uuid)||!Number.isSafeInteger(body.revision)||body.revision<0)return reply(400,{error:"invalid_request"});
 try{
  const data=await readDossier(body);
  if(data===null)return reply(409,{error:"reservation_unavailable"});
  if(!isLocalDossierPayload(data))throw Error("invalid");
  const dossier=Object.fromEntries(DOSSIER_KEYS.map(k=>[k,data[k]]));
  return reply(200,{protocol:PROTOCOL,mode:"local_test_dossier",dossier,providerMappingVerified:false,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"dossier_unavailable"});}
}
// Staging preflight: authenticates a read-only database check and reveals only
// gate values plus a queue count. It never reserves or returns dossier data.
export async function stagingWorkerStatusResponse(request,{secret,readStatus}={}){
 if(!validWorkerSecret(secret))return reply(503,{error:"unavailable"});
 const provided=Buffer.from(request.headers.get("authorization")??"");
 const expected=Buffer.from("Bearer "+secret);
 if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return reply(401,{error:"unauthorized"});
 if(request.method!=="GET")return reply(405,{error:"method_not_allowed"});
 const u=new URL(request.url);
 if(u.pathname!=="/api/if-auto/worker/status"||u.search)return reply(404,{error:"not_found"});
 try{
  const value=await readStatus();
  if(typeof value?.enabled!=="boolean"||typeof value?.workerReady!=="boolean"||
   !Number.isSafeInteger(value?.revision)||value.revision<0||
   !Number.isSafeInteger(value?.queuedJobCount)||value.queuedJobCount<0)return reply(503,{error:"unavailable"});
  return reply(200,{protocol:PROTOCOL,mode:"staging_status_only",stagingDatabaseConnected:true,
   enabled:value.enabled,workerReady:value.workerReady,revision:value.revision,
   queuedJobCount:value.queuedJobCount,canClaim:false,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"unavailable"});}
}