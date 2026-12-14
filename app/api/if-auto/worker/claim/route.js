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
 if(url.pathname!=="/api/if-auto/worker/claim"||url.search)return reply(404,{error:"not_found"});
 const config=stagingWorkerConfig();
 if(!config)return reply(503,{error:"unavailable"});
 if(!authorizeStagingWorker(request,config.secret))return reply(401,{error:"unauthorized"});
 const body=await readBoundJson(request,{maxBytes:16,keys:[]});
 if(!body)return reply(400,{error:"invalid_request"});
 try{
  const db=createStagingWorkerDb(config);
  const {data,error}=await db.rpc("claim_if_auto_next_job");
  if(error)return reply(503,{error:"claim_unavailable",retryAllowed:false});
  if(data?.status==="idle")return reply(200,{protocol:WORKER_PROTOCOL,status:"idle",reason:data.reason,revision:Number.isSafeInteger(Number(data.revision))?Number(data.revision):0,canPurchase:false,canUpload:false});
  if(data?.status==="blocked")return reply(409,{protocol:WORKER_PROTOCOL,status:"blocked",reason:"dossier_gate_changed",manualReviewRequired:true,retryAllowed:false,canPurchase:false,canUpload:false});
  const binding={jobId:data?.jobId,requestId:data?.requestId,leaseToken:data?.leaseToken,revision:Number(data?.revision)};
  if(data?.status!=="reserved"||data?.agentCode!=="if_auto"||!validReservationBinding(binding))return reply(503,{error:"claim_outcome_uncertain",reservationMayBeHeld:true,retryAllowed:false});
  if(!await readCurrentStagingReservation(db,binding))return reply(409,{error:"reservation_changed",reservationRetained:true,manualReviewRequired:true,retryAllowed:false});
  return reply(200,{protocol:WORKER_PROTOCOL,mode:"staging_reserved_job",status:"reserved",...binding,agentCode:"if_auto",canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"claim_unavailable",retryAllowed:false});}
}
