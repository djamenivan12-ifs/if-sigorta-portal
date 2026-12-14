import {validWorkerSecret,PROTOCOL} from "./worker-status-contract.mjs";
import {isLocalDossierPayload} from "./dossier-payload.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const denied=(reason,extra={})=>({status:"blocked",reason,...extra,providerContacted:false,canPurchase:false,canUpload:false,automaticFinalizationAllowed:false,retryAllowed:false});
const validBinding=b=>Boolean(b&&typeof b==="object"&&!Array.isArray(b)&&Object.keys(b).sort().join(",")==="jobId,leaseToken,requestId,revision"&&[b.jobId,b.requestId,b.leaseToken].every(v=>typeof v==="string"&&UUID.test(v))&&Number.isSafeInteger(b.revision)&&b.revision>=0);
// Never forward the bearer to a user-supplied or production host.
const PREVIEW_HOST="if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app";
function stagingRoot(value,allowedHost){
 try{
  const u=new URL(value);
  if(typeof allowedHost!=="string"||allowedHost!==PREVIEW_HOST||u.hostname!==allowedHost||u.port!==""||
   u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)return null;
  return u;
 }catch{return null;}
}
async function postJson(fetcher,url,secret,vercelBypass,body){
 const response=await fetcher(url,{method:"POST",headers:{Authorization:"Bearer "+secret,"x-vercel-protection-bypass":vercelBypass,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!response||typeof response.status!=="number")throw Error("invalid_response");
 let raw;
 try{raw=await response.text();}catch{throw Error("response_unreadable");}
 if(raw.length>12000)throw Error("response_oversize");
 let data=null;try{data=JSON.parse(raw);}catch{}
 return {status:response.status,data};
}
// Read-only bridge handshake. A successful grant is consumed at most once;
// any ambiguous response stops the cycle without retrying the grant or reading.
export async function fetchReservedStagingDossier({baseUrl,allowedHost,secret,vercelBypass,binding,fetcher=fetch,now=Date.now}={}){
 const root=stagingRoot(baseUrl,allowedHost);
 if(!root||!validWorkerSecret(secret)||typeof vercelBypass!=="string"||vercelBypass.length<20||vercelBypass.length>256||vercelBypass===secret||!validBinding(binding))return denied("invalid_staging_configuration");
 const grantUrl=new URL("/api/if-auto/worker/dossier-grant",root);
 let grantResponse;
 try{grantResponse=await postJson(fetcher,grantUrl,secret,vercelBypass,binding);}catch{return denied("grant_request_uncertain");}
 const g=grantResponse.data;
 if(grantResponse.status!==200||g?.protocol!==PROTOCOL||g.status!=="grant_issued"||typeof g.grant!=="string"||g.grant.length<50||g.grant.length>2048||
  !Number.isSafeInteger(g.expiresAt)||g.expiresAt<=now()||g.expiresAt>now()+60000||g.canPurchase!==false||g.canUpload!==false)
  return denied("grant_not_issued", {grantMayBeOutstanding:grantResponse.status===200});
 const dossierUrl=new URL("/api/if-auto/worker/dossier",root);
 let dossierResponse;
 try{dossierResponse=await postJson(fetcher,dossierUrl,secret,vercelBypass,{...binding,grant:g.grant});}
 catch{return denied("dossier_read_uncertain",{grantConsumedPossible:true});}
 const d=dossierResponse.data;
 if(dossierResponse.status!==200||d?.protocol!==PROTOCOL||d.mode!=="staging_reserved_dossier"||d.providerMappingVerified!==false||
  d.canPurchase!==false||d.canUpload!==false||!isLocalDossierPayload(d.dossier))
  return denied("dossier_not_verified",{grantConsumedPossible:true});
 return {status:"staging_dossier_ready",dossier:d.dossier,providerMappingVerified:false,providerContacted:false,canPurchase:false,canUpload:false,automaticFinalizationAllowed:false,retryAllowed:false};
}

/**
 * Claim one IF AUTO staging job and read its immutable dossier. The returned
 * binding contains a lease token needed by subsequent stages; callers must
 * keep it in memory and never print it. Any ambiguous claim is not retried.
 */
export async function fetchNextReservedStagingDossier({baseUrl,allowedHost,secret,vercelBypass,fetcher=fetch,now=Date.now}={}){
 const root=stagingRoot(baseUrl,allowedHost);
 if(!root||!validWorkerSecret(secret)||typeof vercelBypass!=="string"||vercelBypass.length<20||vercelBypass.length>256||vercelBypass===secret)return denied("invalid_staging_configuration");
 let claimResponse;
 try{claimResponse=await postJson(fetcher,new URL("/api/if-auto/worker/claim",root),secret,vercelBypass,{});}
 catch{return denied("claim_request_uncertain",{reservationMayBeHeld:true});}
 const c=claimResponse.data;
 if(claimResponse.status===200&&c?.protocol===PROTOCOL&&c.status==="idle"&&
  ["gate_closed","queue_empty","candidate_unavailable"].includes(c.reason)&&
  Number.isSafeInteger(c.revision)&&c.revision>=0&&c.canPurchase===false&&c.canUpload===false)
  return {status:"idle",reason:c.reason,revision:c.revision,providerContacted:false,canPurchase:false,canUpload:false,automaticFinalizationAllowed:false,retryAllowed:false};
 const binding={jobId:c?.jobId,requestId:c?.requestId,leaseToken:c?.leaseToken,revision:Number(c?.revision)};
 if(claimResponse.status!==200||c?.protocol!==PROTOCOL||c.mode!=="staging_reserved_job"||c.status!=="reserved"||
  c.agentCode!=="if_auto"||c.canPurchase!==false||c.canUpload!==false||!validBinding(binding))
  return denied("claim_outcome_uncertain",{reservationMayBeHeld:c?.reservationRetained===true||![400,401,404].includes(claimResponse.status)});
 const dossier=await fetchReservedStagingDossier({baseUrl,allowedHost,secret,vercelBypass,binding,fetcher,now});
 if(dossier.status!=="staging_dossier_ready")return {...dossier,reservationRetained:true};
 return {...dossier,binding,reservationRetained:true};
}
