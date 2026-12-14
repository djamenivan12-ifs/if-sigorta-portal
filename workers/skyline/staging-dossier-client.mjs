import {validWorkerSecret,PROTOCOL} from "./worker-status-contract.mjs";
import {isLocalDossierPayload} from "./dossier-payload.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const denied=(reason,extra={})=>({status:"blocked",reason,...extra,providerContacted:false,canPurchase:false,canUpload:false,automaticFinalizationAllowed:false,retryAllowed:false});
const validBinding=b=>Boolean(b&&typeof b==="object"&&!Array.isArray(b)&&Object.keys(b).sort().join(",")==="jobId,leaseToken,requestId,revision"&&[b.jobId,b.requestId,b.leaseToken].every(v=>typeof v==="string"&&UUID.test(v))&&Number.isSafeInteger(b.revision)&&b.revision>=0);
const PREVIEW_HOST="if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app";
function stagingRoot(value,allowedHost){
 try{
  const u=new URL(value);
  if(typeof allowedHost!=="string"||allowedHost!==PREVIEW_HOST||u.hostname!==allowedHost||u.port!==""||
   u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)return null;
  return u;
 }catch{return null;}
}
async function postJson(fetcher,url,secret,body){
 const response=await fetcher(url,{method:"POST",headers:{Authorization:"Bearer "+secret,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!response||typeof response.status!=="number")throw Error("invalid_response");
 let raw;
 try{raw=await response.text();}catch{throw Error("response_unreadable");}
 if(raw.length>12000)throw Error("response_oversize");
 let data=null;try{data=JSON.parse(raw);}catch{}
 return {status:response.status,data};
}
// Read-only bridge handshake. A successful grant is consumed at most once;
// any ambiguous response stops the cycle without retrying the grant or reading.
export async function fetchReservedStagingDossier({baseUrl,allowedHost,secret,binding,fetcher=fetch,now=Date.now}={}){
 const root=stagingRoot(baseUrl,allowedHost);
 if(!root||!validWorkerSecret(secret)||!validBinding(binding))return denied("invalid_staging_configuration");
 const grantUrl=new URL("/api/if-auto/worker/dossier-grant",root);
 let grantResponse;
 try{grantResponse=await postJson(fetcher,grantUrl,secret,binding);}catch{return denied("grant_request_uncertain");}
 const g=grantResponse.data;
 if(grantResponse.status!==200||g?.protocol!==PROTOCOL||g.status!=="grant_issued"||typeof g.grant!=="string"||g.grant.length<50||g.grant.length>2048||
  !Number.isSafeInteger(g.expiresAt)||g.expiresAt<=now()||g.expiresAt>now()+60000||g.canPurchase!==false||g.canUpload!==false)
  return denied("grant_not_issued", {grantMayBeOutstanding:grantResponse.status===200});
 const dossierUrl=new URL("/api/if-auto/worker/dossier",root);
 let dossierResponse;
 try{dossierResponse=await postJson(fetcher,dossierUrl,secret,{...binding,grant:g.grant});}
 catch{return denied("dossier_read_uncertain",{grantConsumedPossible:true});}
 const d=dossierResponse.data;
 if(dossierResponse.status!==200||d?.protocol!==PROTOCOL||d.mode!=="staging_reserved_dossier"||d.providerMappingVerified!==false||
  d.canPurchase!==false||d.canUpload!==false||!isLocalDossierPayload(d.dossier))
  return denied("dossier_not_verified",{grantConsumedPossible:true});
 return {status:"staging_dossier_ready",dossier:d.dossier,providerMappingVerified:false,providerContacted:false,canPurchase:false,canUpload:false,automaticFinalizationAllowed:false,retryAllowed:false};
}
