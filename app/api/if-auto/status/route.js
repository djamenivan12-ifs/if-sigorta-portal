import {workerStatusResponse} from "../../../../workers/skyline/worker-status-contract.mjs";

import {readLocalWorkerSettings} from "../../../../lib/automation/read-local-worker-settings.mjs";

// The real Next.js route is deliberately restricted to local development.
// Optional isolated loopback database reader; no customer data or mutations.
export const runtime="nodejs";
export async function GET(request){
 if(process.env.NODE_ENV!=="development"||process.env.IF_AUTO_LOCAL_BRIDGE!=="1"){
  return Response.json({error:"unavailable"},{status:503,headers:{"Cache-Control":"private, no-store"}});
 }
 const url=new URL(request.url);
 if(!["127.0.0.1","localhost"].includes(url.hostname)){
  return Response.json({error:"unavailable"},{status:503,headers:{"Cache-Control":"private, no-store"}});
 }
 return workerStatusResponse(request,{
  secret:process.env.IF_AUTO_WORKER_SECRET,
  readStatus:process.env.IF_AUTO_LOCAL_BRIDGE_DB==="1"?readLocalWorkerSettings:async()=>({enabled:false,workerReady:false,revision:0})
 });
}
