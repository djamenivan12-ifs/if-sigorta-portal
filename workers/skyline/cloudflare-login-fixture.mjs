// Real browser, entirely fictitious site. Every request is fulfilled locally
// or aborted. No actual Skyline URL is navigated and no real secrets are read.
import {authorizedLogin} from "./authorized-login.mjs";
import {inspectAvailableCredit} from "./inspect-credit.mjs";
const fixture="https://if-auto-login.fixture.invalid";
const logical="https://skylinegroupsigorta.com";
const html=`<!doctype html><html lang="tr"><meta charset="utf-8"><body>
<form id="login"><label>Kullanıcı <input type="text" required></label><label>Şifre <input type="password" required></label><button type="submit">Giriş Yap</button></form>
<script>document.querySelector("form").addEventListener("submit",async e=>{
 e.preventDefault();
 const response=await fetch("/session",{method:"POST"});
 if(!response.ok)return;
 history.replaceState(null,"","/");
 document.body.innerHTML="<section><h2>Kredi Bilgileri</h2><p>Mevcut krediniz: 1.000,00 TL</p></section>";
});</script></body></html>`;
const base={syntheticOnly:true,providerContacted:false,purchasePerformed:false,creditRequestPerformed:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false};
export async function runLoginFixture({binding,launch,consumePermit}={}){
 let browser,closed=false,authenticated=false,postCount=0,blocked=0,reason="configuration_missing";
 const receipt=()=>({...base,status:authenticated&&closed&&postCount===1?"passed":"blocked",reason,authenticated,browserClosed:closed,fixturePosts:postCount,blockedRequests:blocked});
 if(!binding||typeof launch!=="function"||typeof consumePermit!=="function")return receipt();
 try{
  if(await consumePermit()!==true){reason="permit_unavailable";return receipt();}
  browser=await launch(binding);
  const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
  await context.route("**/*",async route=>{
   const q=route.request();
   if(q.url()===fixture+"/login"&&q.method()==="GET"&&q.isNavigationRequest())return route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:html});
   if(q.url()===fixture+"/session"&&q.method()==="POST"&&q.resourceType()==="fetch"&&postCount===0){postCount++;return route.fulfill({status:200,contentType:"application/json",body:"{}"});}
   blocked++;return route.abort();
  });
  const page=await context.newPage();
  await page.goto(fixture+"/login",{waitUntil:"domcontentloaded",timeout:20000});
  const virtualUrl=()=>{const u=new URL(page.url());return u.origin===fixture?logical+u.pathname+u.search+u.hash:"about:blank";};
  const facade={url:virtualUrl,locator:s=>page.locator(s),getByRole:(...args)=>page.getByRole(...args),evaluate:(...args)=>page.evaluate(...args)};
  const result=await authorizedLogin({page:facade,username:"fixture-user",password:"fixture-password",authorized:true,singlePage:()=>context.pages().filter(p=>!p.isClosed()).length===1,observeDashboard:async()=>{
   for(let i=0;i<20;i++){if((await inspectAvailableCredit(facade)).status==="observed")return true;await new Promise(r=>setTimeout(r,250));}return false;
  }});
  authenticated=result.authenticated===true;reason=authenticated&&postCount===1?"fixture_dashboard_verified":result.reason;
 }catch{reason="fixture_unavailable";}
 finally{if(browser)try{await browser.close();closed=true;}catch{reason="cleanup_unverified";}}
 return receipt();
}
