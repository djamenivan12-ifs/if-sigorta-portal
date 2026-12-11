import {workerStatusResponse} from "../../../../workers/skyline/worker-status-contract.mjs";

// The real Next.js route is deliberately restricted to local development.
// No database, service-role key, customer data or mutations in this binding.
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
  readStatus:async()=>({enabled:false,workerReady:false,revision:0})
 });
}
