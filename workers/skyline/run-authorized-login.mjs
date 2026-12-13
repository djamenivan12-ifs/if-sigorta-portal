import {createInterface} from "node:readline/promises";
import {redactLoginDiagnostic} from "./login-diagnostic.mjs";
import {loginNetworkAllowed,isLoginApiOrigin} from "./login-network-policy.mjs";
import {authorizedLogin} from "./authorized-login.mjs";
import {inspectAvailableCredit,isCreditDashboard} from "./inspect-credit.mjs";
const origin="https://skylinegroupsigorta.com";
const authorized=process.env.IF_AUTO_AUTHORIZED_PREVIEW==="1"&&process.env.IF_AUTO_AUTHORIZED_LOGIN==="1";
const username=process.env.IF_AUTO_SKYLINE_USERNAME,password=process.env.IF_AUTO_SKYLINE_PASSWORD;
delete process.env.IF_AUTO_SKYLINE_USERNAME;delete process.env.IF_AUTO_SKYLINE_PASSWORD;
const blocked=reason=>({mode:"local_authorized_login_preview",status:"blocked",reason,purchasePerformed:false,creditRequestPerformed:false,automaticRetryAllowed:false});
if(!authorized||!username||!password||process.env.DEBUG||process.env.PWDEBUG){console.log(JSON.stringify(blocked("explicit_opt_in_and_private_credentials_required")));process.exit(1);}
let browser,terminal;
let thirdPartyBlocked=0,sameOriginAuthErrors=0,apiAuthErrors=0,apiSuccessResponses=0,apiFailedRequests=0,creditStatus="not_tested";
try{
 const {chromium}=await import("playwright-core");
 browser=await chromium.launch({headless:false,chromiumSandbox:true});
 const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
 // Only the exact origins observed in normal operator login are allowed.
 await context.route("**/*",async route=>{
  const req=route.request();
  if(!loginNetworkAllowed(req.url(),req.method(),req.resourceType(),req.isNavigationRequest())){thirdPartyBlocked++;return await route.abort();}
  await route.continue();
 });
 context.on("response",r=>{try{if(new URL(r.url()).origin===origin&&[401,403].includes(r.status()))sameOriginAuthErrors++;if(isLoginApiOrigin(r.url())){if([401,403].includes(r.status()))apiAuthErrors++;if(r.status()>=200&&r.status()<300)apiSuccessResponses++;}}catch{}});
 context.on("requestfailed",r=>{if(isLoginApiOrigin(r.url()))apiFailedRequests++;});
 const page=await context.newPage();
 page.on("dialog",d=>{void d.dismiss().catch(()=>{});});
 page.setDefaultTimeout(10000);
 await page.goto(origin+"/login",{waitUntil:"domcontentloaded",timeout:30000});
 const report=await authorizedLogin({page,username,password,authorized,singlePage:()=>context.pages().filter(p=>!p.isClosed()).length===1,observeDashboard:async()=>{
  // No refresh, no new tab, no raw balance in output.
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
   if(!page.url().startsWith(origin+"/"))return false;
   if(isCreditDashboard(page.url())){
    try{creditStatus=(await inspectAvailableCredit(page)).status;if(creditStatus==="observed")return true;}catch{creditStatus="evaluation_unavailable";}
   }
   await new Promise(r=>setTimeout(r,500));
  }
  return false;
 }});
 const visible=async selector=>{try{return await page.locator(selector).count()>0;}catch{return null;}};
 const diagnostic=redactLoginDiagnostic({url:page.url(),creditStatus,loginVisible:await visible('input[type="password"]:visible'),challengeVisible:await visible('iframe[src*="captcha" i]:visible,iframe[src*="challenge" i]:visible,input[autocomplete="one-time-code"]:visible,[data-sitekey]:visible'),thirdPartyBlocked,sameOriginAuthErrors,openPages:context.pages().filter(p=>!p.isClosed()).length});
 console.log(JSON.stringify({...report,diagnostic:{...diagnostic,apiAuthErrors,apiSuccessResponses,apiFailedRequests}},null,2));
 if(report.status!=="passed"){
  process.exitCode=1;
  if(report.loginAttempted&&process.stdin.isTTY){
   terminal=createInterface({input:process.stdin,output:process.stdout});
   await terminal.question("Observez seulement le navigateur : accueil, formulaire de connexion ou erreur. Ne cliquez pas et ne vous reconnectez pas. Appuyez sur Entrée pour fermer. ");
  }
 }
}catch{console.log(JSON.stringify(blocked("browser_or_login_page_unavailable")));process.exitCode=1;}
finally{terminal?.close();try{await browser?.close();}catch{}}
