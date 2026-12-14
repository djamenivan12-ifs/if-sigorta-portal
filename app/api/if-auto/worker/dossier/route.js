import {redeemReservedDossierGrant} from "../../../../../workers/skyline/reserved-dossier-grant.mjs";
import {
 authorizeStagingWorker,
 createStagingWorkerDb,
 readBoundJson,
 readCurrentStagingReservation,
 readStagingReservedDossier,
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
 if(url.pathname!=="/api/if-auto/worker/dossier"||url.search)return reply(404,{error:"not_found"});
 const config=stagingWorkerConfig();
 if(!config)return reply(503,{error:"unavailable"});
 if(!authorizeStagingWorker(request,config.secret))return reply(401,{error:"unauthorized"});
 const body=await readBoundJson(request,{maxBytes:3072,keys:["grant","jobId","leaseToken","requestId","revision"]});
 if(!body||typeof body.grant!=="string"||body.grant.length>2048)return reply(400,{error:"invalid_request"});
 const {grant,...binding}=body;
 if(!validReservationBinding(binding))return reply(400,{error:"invalid_request"});
 let db;
 try{db=createStagingWorkerDb(config);}catch{return reply(503,{error:"unavailable"});}
 const result=await redeemReservedDossierGrant(grant,binding,{
  key:config.signingKey,
  consumeOnce:async claims=>{
   const {data,error}=await db.rpc("consume_if_auto_dossier_grant",{
    p_nonce:claims.nonce,p_job_id:claims.jobId,p_request_id:claims.requestId,
    p_lease_token:claims.leaseToken,p_revision:claims.revision,
    p_issued_at:new Date(claims.issuedAt).toISOString(),
    p_expires_at:new Date(claims.expiresAt).toISOString(),
   });
   if(error)throw Error("grant_consume_unavailable");
   return data===true;
  },
  readCurrentReservation:async current=>Boolean(await readCurrentStagingReservation(db,current)),
 });
 if(result.status!=="reserved_read_granted")return reply(409,{error:"grant_denied",retryAllowed:false});
 try{
  const dossier=await readStagingReservedDossier(db,binding);
  if(!dossier)return reply(409,{error:"reservation_changed",retryAllowed:false});
  return reply(200,{protocol:WORKER_PROTOCOL,mode:"staging_reserved_dossier",dossier,providerMappingVerified:false,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"dossier_read_failed",retryAllowed:false});}
}
