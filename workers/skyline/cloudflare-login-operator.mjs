// Loopback only. Real login invocation disabled by default, no account credentials.
import {validInvocationToken,sanitizeInvocationReceipt} from "./hosted-login-invocation.mjs";
import {isEmptyFixtureRequest} from "./cloudflare-login-fixture-request.mjs";
let invoked=false;
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function operatorProbe(request,env){
 const u=new URL(request.url);
 if(!["localhost","127.0.0.1"].includes(u.hostname)||u.search)return reply({error:"not_found"},404);
 if(request.method==="POST"&&u.pathname==="/run"){
  if(env.IF_AUTO_LOCAL_LOGIN_RUN!=="one-shot")return reply({error:"local_run_disabled"},403);
  if(request.headers.get("Origin")!==null||request.headers.get("Sec-Fetch-Site")!==null)return reply({error:"browser_request_rejected"},403);
  const header=request.headers.get("Authorization")??"";
  const token=header.startsWith("Bearer ")?header.slice(7):"";
  if(!validInvocationToken(token)||!await isEmptyFixtureRequest(request))return reply({error:"invalid_invocation"},400);
  if(invoked)return reply({error:"local_attempt_already_used"},409);
  invoked=true;
  try{
   const result=sanitizeInvocationReceipt(await env.LOGIN_PREVIEW.run(token));
   if(!result)return reply({error:"outcome_unverified_no_retry"},502);
   return reply(result,result.status==="passed"?200:409);
  }catch{return reply({error:"outcome_unverified_no_retry"},503);}
 }
 if(request.method!=="GET"||u.pathname!=="/status")return reply({error:"not_found"},404);
 try{
  const r=await env.LOGIN_PREVIEW.status();
  if(r?.mode!=="hosted_login_only_preview"||typeof r.hostedLoginEnabled!=="boolean"||typeof r.providerApproved!=="boolean"||r.canPurchase!==false||r.canUpload!==false||r.automaticRetryAllowed!==false)return reply({error:"unexpected_status"},502);
  const closed=!r.hostedLoginEnabled&&!r.providerApproved;
  return reply({status:closed?"connected_closed":"connected_not_closed",hostedLoginEnabled:r.hostedLoginEnabled,providerApproved:r.providerApproved,canPurchase:false,canUpload:false,automaticRetryAllowed:false,browserInvoked:false},closed?200:409);
 }catch{return reply({error:"private_binding_unavailable"},503);}
}
export default {fetch:operatorProbe};
