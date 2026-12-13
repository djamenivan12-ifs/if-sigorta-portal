// Local Wrangler dev only. No credentials or live operations.
import {validInvocationToken} from "./hosted-login-invocation.mjs";
import {isEmptyFixtureRequest} from "./cloudflare-login-fixture-request.mjs";
const paths={"/new-one-year":"new-one-year","/existing-two-year":"existing-two-year"};
const used=new Set();
const holdReasons=new Set(["configuration_closed","invalid_scenario","permit_unavailable","limits_unverified","concurrency_limit","acquisition_rate_limit","daily_browser_limit","browser_rate_or_quota_limit","browser_launch_unverified","browser_setup_unverified","login_unverified","form_unverified","quote_unverified","cleanup_unverified","fixture_unavailable"]);
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function preparationOperator(request,env){
 const u=new URL(request.url);
 if(!["localhost","127.0.0.1"].includes(u.hostname)||u.search)return reply({error:"not_found"},404);
 if(request.method==="GET"&&u.pathname==="/status"){
  try{const r=await env.PREPARATION_PREVIEW.status();if(r?.mode!=="synthetic-preparation"||typeof r.enabled!=="boolean"||r.providerContacted!==false||r.canPurchase!==false||r.canUpload!==false)return reply({error:"unexpected_status"},502);return reply({status:r.enabled?"connected_enabled":"connected_closed",syntheticOnly:true,canPurchase:false,canUpload:false});}catch{return reply({error:"binding_unavailable"},503);}
 }
 if(request.method==="GET"&&u.pathname==="/diagnostic"){
  if(env.IF_AUTO_PREPARATION_LOCAL_MODE!=="off"||request.headers.has("Origin")||request.headers.has("Sec-Fetch-Site"))return reply({error:"disabled"},403);
  try{
   const r=await env.PREPARATION_PREVIEW.diagnostic();
   if(r?.mode!=="closed_preparation_diagnostic"||r.status!=="observed"||r.syntheticOnly!==true||r.browserInvoked!==false||r.canPurchase!==false||r.canUpload!==false||r.automaticRetryAllowed!==false||r.dailyBudgetVerified!==false||![r.oneYearPermit,r.twoYearPermit].every(v=>["unused","consumed","unknown"].includes(v))||!["acquisition_available","acquisition_rate_limit","concurrency_limit","limits_unverified"].includes(r.acquisition))return reply({error:"diagnostic_unverified"},409);
   return reply({status:"observed",oneYearPermit:r.oneYearPermit,twoYearPermit:r.twoYearPermit,acquisition:r.acquisition,dailyBudgetVerified:false,browserInvoked:false,canPurchase:false,canUpload:false});
  }catch{return reply({error:"diagnostic_unavailable"},503);}
 }
 const scenario=Object.hasOwn(paths,u.pathname)?paths[u.pathname]:null;
 if(request.method!=="POST"||!scenario)return reply({error:"not_found"},404);
 if(env.IF_AUTO_PREPARATION_LOCAL_MODE!=="synthetic-only")return reply({error:"disabled"},403);
 if(request.headers.has("Origin")||request.headers.has("Sec-Fetch-Site"))return reply({error:"browser_request_rejected"},403);
 const h=request.headers.get("Authorization")??"",token=h.startsWith("Bearer ")?h.slice(7):"";
 if(!validInvocationToken(token)||!await isEmptyFixtureRequest(request))return reply({error:"invalid_request"},400);
 if(used.has(scenario))return reply({error:"scenario_already_attempted"},409);
 used.add(scenario);
 try{
  const r=await env.PREPARATION_PREVIEW.run(token,scenario);
  if(r?.syntheticOnly!==true||r.providerContacted!==false||r.purchasePerformed!==false||r.canPurchase!==false||r.canUpload!==false||r.automaticRetryAllowed!==false||!["passed","blocked"].includes(r.status))throw Error("invalid");
  const out={status:r.status,reason:r.status==="passed"?"stopped_before_purchase":holdReasons.has(r.reason)?r.reason:"fixture_held",syntheticOnly:true,providerContacted:false,purchasePerformed:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false};
  for(const k of ["loginVerified","sameTabFormVerified","fixtureQuoteVerified","existingIdentityPreserved","browserClosed","financialInputsVerified"]){if(typeof r[k]==="boolean")out[k]=r[k];}
  for(const k of ["loginPosts","quotePosts","blockedRequests"]){if(Number.isSafeInteger(r[k])&&r[k]>=0)out[k]=r[k];}
  if(r.status==="passed"&&(!out.loginVerified||!out.sameTabFormVerified||!out.fixtureQuoteVerified||!out.existingIdentityPreserved||!out.browserClosed||out.loginPosts!==1||out.quotePosts!==1||out.financialInputsVerified!==false))throw Error("invalid");
  return reply(out,r.status==="passed"?200:409);
 }catch{return reply({error:"outcome_unverified_no_retry"},503);}
}
export default {fetch:preparationOperator};
