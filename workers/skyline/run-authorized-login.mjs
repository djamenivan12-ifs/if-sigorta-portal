import {authorizedLogin} from "./authorized-login.mjs";
import {inspectAvailableCredit,isCreditDashboard} from "./inspect-credit.mjs";
const origin="https://skylinegroupsigorta.com";
const authorized=process.env.IF_AUTO_AUTHORIZED_PREVIEW==="1"&&process.env.IF_AUTO_AUTHORIZED_LOGIN==="1";
const username=process.env.IF_AUTO_SKYLINE_USERNAME,password=process.env.IF_AUTO_SKYLINE_PASSWORD;
delete process.env.IF_AUTO_SKYLINE_USERNAME;delete process.env.IF_AUTO_SKYLINE_PASSWORD;
const blocked=reason=>({mode:"local_authorized_login_preview",status:"blocked",reason,purchasePerformed:false,creditRequestPerformed:false,automaticRetryAllowed:false});
if(!authorized||!username||!password||process.env.DEBUG||process.env.PWDEBUG){console.log(JSON.stringify(blocked("explicit_opt_in_and_private_credentials_required")));process.exit(1);}
let browser;
try{
 const {chromium}=await import("playwright-core");
 browser=await chromium.launch({headless:false,chromiumSandbox:true});
 const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
 // This first rehearsal denies every third-party request. If Skyline needs a
 // separate verified API host, review it before widening the policy.
 await context.route("**/*",async route=>{
  try{if(new URL(route.request().url()).origin!==origin)return await route.abort();}catch{return await route.abort();}
  await route.continue();
 });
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
    try{if((await inspectAvailableCredit(page)).status==="observed")return true;}catch{}
   }
   await new Promise(r=>setTimeout(r,500));
  }
  return false;
 }});
 console.log(JSON.stringify(report,null,2));
 if(report.status!=="passed")process.exitCode=1;
}catch{console.log(JSON.stringify(blocked("browser_or_login_page_unavailable")));process.exitCode=1;}
finally{try{await browser?.close();}catch{}}
