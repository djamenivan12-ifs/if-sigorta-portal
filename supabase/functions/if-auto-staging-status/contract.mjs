// Restricted staging-only read contract. No data or mutation capability.
export const PROJECT="https://zgqbjbrsagsbliemytqo.supabase.co";
export const PROTOCOL="if-auto-staging-status-v1";
const tokenPattern=/^[a-f0-9]{64}$/;
const reply=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export async function handleStatus(request,{project,secret,readStatus}={}){
 if(project!==PROJECT||typeof secret!=="string"||!tokenPattern.test(secret))return reply(503,{error:"unavailable"});
 if(request.method!=="GET")return reply(405,{error:"method_not_allowed"});
 const provided=request.headers.get("authorization")??"";
 if(!/^Bearer [a-f0-9]{64}$/.test(provided))return reply(401,{error:"unauthorized"});
 // Fixed-size comparison; the dedicated random secret is never returned.
 let different=0;for(let i=0;i<64;i++)different|=provided.charCodeAt(i+7)^secret.charCodeAt(i);
 if(different!==0)return reply(401,{error:"unauthorized"});
 const url=new URL(request.url);
 if(url.search||url.hash)return reply(400,{error:"invalid_request"});
 try{
  const row=await readStatus();
  if(row?.enabled!==false||row.worker_ready!==false||!Number.isSafeInteger(row.revision)||row.revision<0)return reply(503,{error:"gate_not_closed"});
  return reply(200,{protocol:PROTOCOL,environment:"staging",enabled:false,workerReady:false,revision:row.revision,canClaim:false,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"unavailable"});}
}
