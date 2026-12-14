import { validWorkerSecret, PROTOCOL } from "./worker-status-contract.mjs";

const PREVIEW_HOST="if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app";
const blocked=(reason)=>({status:"blocked",reason,canClaim:false,canPurchase:false,canUpload:false});

function validConfig({baseUrl,allowedHost,secret,vercelBypass}={}){
 try{
  const url=new URL(baseUrl);
  return allowedHost===PREVIEW_HOST&&url.protocol==="https:"&&url.hostname===PREVIEW_HOST&&url.port===""&&
   url.pathname==="/"&&!url.username&&!url.password&&!url.search&&!url.hash&&validWorkerSecret(secret)&&
   typeof vercelBypass==="string"&&vercelBypass.length>=20&&vercelBypass.length<=256&&vercelBypass!==secret;
 }catch{return false;}
}

// One bounded GET only. This verifies the staging bridge without claiming a job.
export async function probeStagingWorkerStatus({baseUrl,allowedHost,secret,vercelBypass,fetcher=fetch}={}){
 if(!validConfig({baseUrl,allowedHost,secret,vercelBypass}))return blocked("invalid_staging_configuration");
 let response,raw;
 try{
  response=await fetcher(new URL("/api/if-auto/worker/status",baseUrl),{
   method:"GET",headers:{Authorization:"Bearer "+secret,"x-vercel-protection-bypass":vercelBypass,Accept:"application/json"},
   redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
  });
  if(!response||typeof response.status!=="number"||response.status!==200)return blocked("status_endpoint_unavailable");
  raw=await response.text();
 }catch{return blocked("status_request_uncertain");}
 if(typeof raw!=="string"||raw.length>4096)return blocked("status_response_invalid");
 let data;try{data=JSON.parse(raw);}catch{return blocked("status_response_invalid");}
 const expected=["protocol","mode","stagingDatabaseConnected","enabled","workerReady","revision","queuedJobCount","canClaim","canPurchase","canUpload"].sort().join(",");
 if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).sort().join(",")!==expected||
  data.protocol!==PROTOCOL||data.mode!=="staging_status_only"||data.stagingDatabaseConnected!==true||
  typeof data.enabled!=="boolean"||typeof data.workerReady!=="boolean"||
  !Number.isSafeInteger(data.revision)||data.revision<0||
  !Number.isSafeInteger(data.queuedJobCount)||data.queuedJobCount<0||
  data.canClaim!==false||data.canPurchase!==false||data.canUpload!==false)return blocked("status_response_unverified");
 return {status:"connected_staging_status_only",...data,
  queueState:data.queuedJobCount===0?"empty":data.queuedJobCount===1?"one_queued_job":"multiple_queued_jobs"};
}