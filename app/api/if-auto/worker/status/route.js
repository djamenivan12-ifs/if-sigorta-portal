import {
 authorizeStagingWorker,
 createStagingWorkerDb,
 stagingWorkerConfig,
} from "@/lib/automation/if-auto-staging-worker.mjs";
import { stagingWorkerStatusResponse } from "../../../../../workers/skyline/worker-status-contract.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const unavailable=()=>Response.json({error:"unavailable"},{status:503,headers});

export async function GET(request){
 const url=new URL(request.url);
 if(url.pathname!=="/api/if-auto/worker/status"||url.search)return Response.json({error:"not_found"},{status:404,headers});
 const config=stagingWorkerConfig();
 if(!config)return unavailable();
 if(!authorizeStagingWorker(request,config.secret))return Response.json({error:"unauthorized"},{status:401,headers});
 try{
  const db=createStagingWorkerDb(config);
  return await stagingWorkerStatusResponse(request,{
   secret:config.secret,
   readStatus:async()=>{
    const settings=await db.from("if_auto_settings").select("enabled,worker_ready,revision").eq("agent_code","if_auto").maybeSingle();
    if(settings.error||!settings.data)throw Error("settings_unavailable");
    const revision=Number(settings.data.revision);
    if(!Number.isSafeInteger(revision)||revision<0)throw Error("settings_invalid");
    const queue=await db.from("if_auto_jobs").select("id",{count:"exact",head:true}).eq("agent_code","if_auto").eq("state","queued");
    if(queue.error||!Number.isSafeInteger(queue.count)||queue.count<0)throw Error("queue_unavailable");
    return {enabled:settings.data.enabled,workerReady:settings.data.worker_ready,revision,queuedJobCount:queue.count};
   },
  });
 }catch{return unavailable();}
}