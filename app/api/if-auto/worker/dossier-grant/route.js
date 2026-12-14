import {mintReservedDossierGrant} from "../../../../../workers/skyline/reserved-dossier-grant.mjs";
import {
 authorizeStagingWorker,
 createStagingWorkerDb,
 readBoundJson,
 readCurrentStagingReservation,
 stagingWorkerConfig,
 validReservationBinding,
 WORKER_PROTOCOL,
} from "@/lib/automation/if-auto-staging-worker.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const reply=(status,body)=>Response.json(body,{status,headers});

export async function POST(request){
 const url=new URL(request.url);
 if(url.pathname!=="/api/if-auto/worker/dossier-grant"||url.search)return reply(404,{error:"not_found"});
 const config=stagingWorkerConfig();
 if(!config)return reply(503,{error:"unavailable"});
 if(!authorizeStagingWorker(request,config.secret))return reply(401,{error:"unauthorized"});
 const binding=await readBoundJson(request,{maxBytes:1024,keys:["jobId","leaseToken","requestId","revision"]});
 if(!validReservationBinding(binding))return reply(400,{error:"invalid_request"});
 try{
  const db=createStagingWorkerDb(config);
  if(!await readCurrentStagingReservation(db,binding))return reply(409,{error:"reservation_unavailable"});
  const grant=mintReservedDossierGrant(binding,{key:config.signingKey,ttlMs:30000});
  const claims=JSON.parse(Buffer.from(grant.split(".")[0],"base64url").toString("utf8"));
  const {data,error}=await db.rpc("issue_if_auto_dossier_grant",{
   p_nonce:claims.nonce,p_job_id:claims.jobId,p_request_id:claims.requestId,
   p_lease_token:claims.leaseToken,p_revision:claims.revision,
   p_issued_at:new Date(claims.issuedAt).toISOString(),
   p_expires_at:new Date(claims.expiresAt).toISOString(),
  });
  if(error)return reply(503,{error:"grant_storage_unavailable",retryAllowed:false});
  if(data!==true)return reply(409,{error:"grant_not_issued",retryAllowed:false});
  return reply(200,{protocol:WORKER_PROTOCOL,status:"grant_issued",grant,expiresAt:claims.expiresAt,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"grant_unavailable",retryAllowed:false});}
}
