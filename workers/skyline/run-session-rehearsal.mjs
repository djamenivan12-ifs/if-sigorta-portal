import {createInterface} from "node:readline/promises";
import {rehearseSession} from "./session-rehearsal.mjs";
import {diagnoseSession} from "./session-diagnostic.mjs";
import {inspectAvailableCredit,isCreditDashboard} from "./inspect-credit.mjs";
const origin="https://skylinegroupsigorta.com";
if(process.env.IF_AUTO_AUTHORIZED_PREVIEW!=="1"||process.env.IF_AUTO_SESSION_REHEARSAL!=="1"){
 console.log(JSON.stringify({status:"blocked",reason:"explicit_session_test_opt_in_required",purchasePerformed:false}));process.exit(1);
}
let terminal,first;
async function open(storageState){
 const {chromium}=await import("playwright-core");
 const browser=await chromium.launch({headless:false,chromiumSandbox:true});
 try{
  const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block",...(storageState?{storageState}:{})});
  context.on("page",p=>{p.on("dialog",d=>{void d.dismiss().catch(()=>{});});p.setDefaultTimeout(10000);});
  // No automation on unrelated navigation or authentication challenge.
  await context.route("**/*",async route=>{
   const req=route.request();
   if(req.isNavigationRequest()){try{if(new URL(req.url()).origin!==origin)return await route.abort();}catch{return await route.abort();}}
   await route.continue();
  });
  const page=await context.newPage();
  await page.goto(origin+(storageState?"/":"/login"),{waitUntil:"domcontentloaded",timeout:30000});
  return {context,page,storageState:()=>context.storageState(),close:()=>browser.close()};
 }catch(e){await browser.close();throw e;}
}
async function observe(handle,expectedPages=1){
 const {page,context}=handle;
 if(context.pages().filter(p=>!p.isClosed()).length!==expectedPages)return {url:"about:blank",loginVisible:false,challengeVisible:false,authenticatedMarkerVisible:false};
 const url=page.url();
 if(new URL(url).origin!==origin)return {url:"about:blank",loginVisible:false,challengeVisible:false,authenticatedMarkerVisible:false};
 const visible=async locator=>{for(const item of await locator.all())if(await item.isVisible())return true;return false;};
 const loginVisible=await visible(page.locator('input[type="password"]'))||await visible(page.getByRole("button",{name:"Giriş Yap",exact:true}));
 const challengeVisible=await visible(page.locator('iframe[src*="captcha" i],iframe[src*="challenge" i],input[autocomplete="one-time-code"],[data-sitekey]'));
 let authenticatedMarkerVisible=false;
 if(!loginVisible&&!challengeVisible&&isCreditDashboard(url)){
  // Use known dashboard structure; never emit the observed balance or page content.
  for(let i=0;i<5;i++){
   if(page.url()!==url)break;
   const credit=await inspectAvailableCredit(page);
   if(credit.status==="observed"){authenticatedMarkerVisible=true;break;}
   await new Promise(resolve=>setTimeout(resolve,1000));
  }
 }
 return {url:page.url(),loginVisible,challengeVisible,authenticatedMarkerVisible};
}
try{
 terminal=createInterface({input:process.stdin,output:process.stdout});
 first=await open();
 console.log("Connectez-vous manuellement. Restez sur Ana Sayfa, avec Kredi Bilgileri affiché. N'ouvrez aucun dossier et ne demandez aucun devis ou crédit.");
 if((await terminal.question("Tapez OK lorsque le tableau de bord est prêt : ")).trim()!=="OK")throw Error("cancelled");
 let report;
 if(process.argv.includes("--diagnose")){
  report=await diagnoseSession({
   observeInitial:()=>observe(first),
   readCounts:async()=>{
    if(!isCreditDashboard(first.page.url()))throw Error("unexpected_dashboard");
    const cookies=await first.context.cookies(origin);
    const counts=await first.page.evaluate(async()=>{
     if(location.origin!=="https://skylinegroupsigorta.com")throw Error("unexpected_origin");
     let indexedDbDatabases=null;
     try{if(typeof indexedDB.databases==="function")indexedDbDatabases=(await indexedDB.databases()).length;}catch{}
     return {localStorageEntries:localStorage.length,sessionStorageEntries:sessionStorage.length,indexedDbDatabases};
    });
    return {...counts,secureCookies:cookies.filter(c=>c.secure).length,nonSecureCookies:cookies.filter(c=>!c.secure).length};
   },
   reloadAndObserve:async()=>{
    if(!isCreditDashboard(first.page.url()))throw Error("unexpected_dashboard");
    console.log("Dans le navigateur, actualisez Ana Sayfa avec F5. Si la page de connexion réapparaît, ne vous reconnectez pas.");
    if((await terminal.question("Quand la page est stabilisée, tapez OK : ")).trim()!=="OK")throw Error("cancelled");
    return observe(first);
   },
   newTabAndObserve:async()=>{
    console.log("Gardez le premier onglet ouvert. Ouvrez un nouvel onglet vide avec Ctrl+T et saisissez https://skylinegroupsigorta.com/ . Ne dupliquez pas le premier onglet. Si une connexion est demandée, ne vous reconnectez pas.");
    if((await terminal.question("Quand le nouvel onglet est stabilisé, tapez OK : ")).trim()!=="OK")throw Error("cancelled");
    const pages=first.context.pages().filter(p=>!p.isClosed()&&p!==first.page);
    if(pages.length!==1)throw Error("unexpected_tab_count");
    return observe({page:pages[0],context:first.context},2);
   }
  });
 }else{
  report=await rehearseSession({first,observe,openFresh:open});
  first=null;
 }
 console.log(JSON.stringify(report,null,2));
 if(!["passed","observed"].includes(report.status))process.exitCode=1;
}catch{console.log(JSON.stringify({status:"blocked",reason:"session_rehearsal_unavailable",purchasePerformed:false}));process.exitCode=1;}
finally{terminal?.close();try{await first?.close();}catch{}}
