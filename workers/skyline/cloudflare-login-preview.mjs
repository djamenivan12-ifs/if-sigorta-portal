// Isolated hosted login candidate; not connected to HTTP, Cron, queue or production.
// Inject the Cloudflare Playwright launch function and an atomic one-use permit.
import {authorizedLogin,selectors} from "./authorized-login.mjs";
import {loginNetworkAllowed,isLoginApiOrigin} from "./login-network-policy.mjs";
import {inspectAvailableCredit,isCreditDashboard} from "./inspect-credit.mjs";
const site="https://skylinegroupsigorta.com";
const base={mode:"hosted_login_only_preview",canClaim:false,canPurchase:false,canUpload:false,purchasePerformed:false,creditRequestPerformed:false,uploaded:false,automaticRetryAllowed:false};
const valid=v=>typeof v==="string"&&v.length>0&&v.length<=512&&!/[\x00-\x1f\x7f]/u.test(v);
export async function hostedLoginPreview(env,{launch,consumePermit,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 let browser,attempted=false,authenticated=false,cleanupConfirmed=false,reason="preview_disabled";
 const counts={blocked:0,apiSuccess:0,apiAuthErrors:0,apiFailed:0};
 const receipt=()=>({...base,status:authenticated&&cleanupConfirmed?"passed":"blocked",reason,loginAttempted:attempted,authenticated,browserClosed:cleanupConfirmed,diagnostic:{...counts}});
 if(env?.IF_AUTO_HOSTED_LOGIN_MODE!=="login-only"||env?.IF_AUTO_PROVIDER_LOGIN_APPROVED!=="1")return receipt();
 if(!env.BROWSER||!valid(env.SKYLINE_USERNAME)||!valid(env.SKYLINE_PASSWORD)||typeof launch!=="function"||typeof consumePermit!=="function"){reason="missing_private_configuration";return receipt();}
 try{
  // A durable, atomic, previously unused permit must be consumed before launch.
  // Never release it after an uncertain attempt. No retry even if launch fails.
  if(await consumePermit()!==true){reason="permit_unavailable";return receipt();}
  browser=await launch(env.BROWSER);
  const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
  let postAllowed=false,postUsed=false;
  await context.route("**/*",async route=>{
   const q=route.request(),method=q.method(),kind=q.resourceType(),url=q.url(),nav=q.isNavigationRequest();
   let allow=loginNetworkAllowed(url,method,kind,nav);
   if(nav){try{const u=new URL(url);allow=allow&&u.origin===site&&["/login","/"].includes(u.pathname)&&!u.search&&!u.hash&&method==="GET";}catch{allow=false;}}
   // Only a single browser-originated API POST in the login submission phase.
   // GETs on the observed origins are required by the real dashboard.
   if(method==="POST"){allow=allow&&postAllowed&&!postUsed&&isLoginApiOrigin(url);if(allow)postUsed=true;}
   if(!allow){counts.blocked++;return route.abort();}
   return route.continue();
  });
  const page=await context.newPage();
  page.on("dialog",d=>{void d.dismiss().catch(()=>{});});
  page.on("response",r=>{if(isLoginApiOrigin(r.url())){if(r.status()>=200&&r.status()<300)counts.apiSuccess++;if([401,403].includes(r.status()))counts.apiAuthErrors++;}});
  page.on("requestfailed",r=>{if(isLoginApiOrigin(r.url()))counts.apiFailed++;});
  const singlePage=()=>context.pages().filter(p=>!p.isClosed()).length===1;
  await page.goto(site+"/login",{waitUntil:"domcontentloaded",timeout:30000});
  // Wrap only the exact login button click, not navigation or field filling.
  const guardedPage={url:()=>page.url(),locator:s=>page.locator(s),getByRole:(role,options)=>{
   const button=page.getByRole(role,options);
   return {count:()=>button.count(),isVisible:()=>button.isVisible(),isEnabled:()=>button.isEnabled(),click:async opts=>{postAllowed=true;return button.click(opts);}};
  }};
  const result=await authorizedLogin({page:guardedPage,username:env.SKYLINE_USERNAME,password:env.SKYLINE_PASSWORD,authorized:true,singlePage,observeDashboard:async()=>{
   const end=clock()+15000;
   for(let i=0;i<31&&clock()<end;i++){
    if(!singlePage()||!page.url().startsWith(site+"/")||await page.locator(selectors.challenge).count()>0)return false;
    if(isCreditDashboard(page.url())){try{if((await inspectAvailableCredit(page)).status==="observed")return true;}catch{}}
    await sleep(500);
   }
   return false;
  }});
  attempted=result.loginAttempted===true;authenticated=result.authenticated===true&&postUsed;reason=authenticated?"dashboard_verified_same_tab":result.reason==="dashboard_verified_same_tab"?"login_post_not_observed":result.reason;
 }catch{reason="hosted_login_outcome_unverified";}
 finally{if(browser){try{await browser.close();cleanupConfirmed=true;}catch{reason="browser_cleanup_unverified";}}}
 return receipt();
}
