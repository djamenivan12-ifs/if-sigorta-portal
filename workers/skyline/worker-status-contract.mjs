import {timingSafeEqual} from "node:crypto";
// Transport contract only; deliberately no database or mutation dependency.
// A future Next route can bind an internal server-side status reader.
export const PROTOCOL="if-auto-preview-v1";
export function validWorkerSecret(secret){return typeof secret==="string"&&/^[a-f0-9]{64}$/u.test(secret);}
const reply=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export async function workerStatusResponse(request,{secret,readStatus}={}){
 if(!validWorkerSecret(secret))return reply(503,{error:"unavailable"});
 const provided=Buffer.from(request.headers.get("authorization")??"");
 const expected=Buffer.from("Bearer "+secret);
 if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return reply(401,{error:"unauthorized"});
 if(request.method!=="GET")return reply(405,{error:"method_not_allowed"});
 const u=new URL(request.url);
 if(u.pathname!=="/api/if-auto/status"||u.search)return reply(404,{error:"not_found"});
 try{
  const value=await readStatus();
  if(typeof value?.enabled!=="boolean"||typeof value?.workerReady!=="boolean"||!Number.isSafeInteger(value?.revision)||value.revision<0)return reply(503,{error:"unavailable"});
  // Never expose dossier identifiers, credentials, customers, or reservation tokens.
  // The current protocol cannot reserve, purchase, upload, finalize or mutate.
  return reply(200,{protocol:PROTOCOL,mode:"status_only",enabled:value.enabled,workerReady:false,revision:value.revision,canClaim:false,canPurchase:false,canUpload:false});
 }catch{return reply(503,{error:"unavailable"});}
}
