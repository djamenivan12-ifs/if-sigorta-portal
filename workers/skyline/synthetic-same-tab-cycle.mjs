// Fixed browser fixture only. No external navigation, account secrets, live
// dossier, financial transaction or operational queue. All requests intercepted.
import {classifyLaunchFailure} from "./browser-acquisition-preview.mjs";
import {authorizedLogin} from "./authorized-login.mjs";
import {inspectAvailableCredit} from "./inspect-credit.mjs";
import {prepareClientForQuote} from "./client-profile.mjs";
import {enterDocumentOnBlur} from "./lookup-trigger.mjs";
import {writeKnownField,recheckPreparedDossier,prepareObservedExistingClient} from "./supervised-prepare.mjs";
import {inspectQuoteStructure} from "./supervised-quote.mjs";
import {simulateSelection} from "./simulate-selection.mjs";
const origin="https://if-auto-preparation.fixture.invalid",logical="https://skylinegroupsigorta.com";
const formPath="/app/ysSatinAlma";
const loginHtml='<!doctype html><meta charset="utf-8"><form><label>Utilisateur <input type="text"></label><label>Mot de passe <input type="password"></label><button>Giriş Yap</button></form><script>document.querySelector("form").onsubmit=async e=>{e.preventDefault();if(!(await fetch("/session",{method:"POST"})).ok)return;history.replaceState(null,"","/");document.body.innerHTML="<section><h2>Kredi Bilgileri</h2><p>Mevcut krediniz: 1.000,00 TL</p></section>";};</script>';
const clientFor=years=>({passport:"FIXTURE123",kimlik:"",hasKimlik:false,kimlikExpirationDate:"",birthDate:"2000-01-01",firstName:"TEST",lastName:"EXEMPLE",gender:"Erkek",nationality:"Kamerun",province:"Karabük",district:"Merkez",address:"TEST ADDRESS",startDate:"2027-01-01",durationYears:years});
const identity=["birthDate","firstName","lastName","gender","nationality"],address=["province","district","address"];
function formHtml(existing, fault){
 const field=(label,id,type="text")=>'<div><label>'+label+'<input id="'+id+'" type="'+type+'"></label></div>';
 const select=(label,id,options)=>'<div><span>'+label+'</span><select id="'+id+'"><option value="">Seçiniz</option>'+options.map(x=>'<option>'+x+'</option>').join("")+'</select></div>';
 return '<!doctype html><meta charset="utf-8">'+field("Pasaport No","passport")+field("Kimlik No","kimlik")+field("Doğum Tarihi","birthDate","date")+field("Adı","firstName")+field("Soyadı","lastName")+select("Cinsiyet","gender",["Erkek","Kadın"])+select("Uyruğu","nationality",["Kamerun"])+select("İl","province",["Karabük"])+select("İlçe","district",["Merkez"])+field("Adres","address")+field("Başlangıç Tarihi","startDate","date")+select("Poliçe Süresi","durationYears",["1 Yıl","2 Yıl"])+field("Bitiş Tarihi","endDate","date")+'<div id="lookup" data-state="pending"></div><button id="quote" type="button">Fiyatları gör</button><div id="offers"></div><script>'+
 'const el=id=>document.getElementById(id);const person='+JSON.stringify(clientFor(2))+';let identityWrites=0;window.fixtureIdentityWrites=()=>identityWrites;for(const k of '+JSON.stringify(identity)+')el(k).addEventListener("input",()=>identityWrites++);'+
 'el("passport").addEventListener("blur",()=>{if(el("passport").value!=="FIXTURE123")return;'+(existing?'for(const k of '+JSON.stringify(identity)+'){el(k).value=person[k];el(k).disabled=true;}':'')+(fault==="identity_mismatch"?'el("lastName").value="OTHER";':'')+'el("lookup").dataset.state="'+(existing?"found":"not_found")+'";});'+
 'function dates(){const s=el("startDate").value,y=parseInt(el("durationYears").value);if(s&&y)el("endDate").value=String(Number(s.slice(0,4))+y)+s.slice(4);}el("startDate").onchange=dates;el("durationYears").onchange=dates;'+
 'el("quote").onclick=async()=>{const r=await fetch("/quote",{method:"POST"});if(r.ok)el("offers").innerHTML=await r.text();};</script>';
}
function offerHtml(years){return '<table><thead><tr><th>Şirket</th><th>Ürün</th><th>Tahsilat</th><th>Satın Al</th></tr></thead><tbody>'+[["GULF",414],["DEMİR",498]].map(([c,p])=>'<tr><td>'+c+'</td><td>ECO</td><td>'+p*years+',00 TL</td><td><button type="button" title="Kredi ile anında kes">Fixture only</button></td></tr>').join("")+'</tbody></table>';}
const base={syntheticOnly:true,providerContacted:false,purchasePerformed:false,creditRequestPerformed:false,uploaded:false,notificationSent:false,automaticRetryAllowed:false,canPurchase:false,canUpload:false,financialInputsVerified:false};
export async function rehearseSameTab({mode,scenario,binding,launch,consumePermit,fault=null}={}){
 let browser,closed=false,loginVerified=false,formVerified=false,quoteVerified=false,loginPosts=0,quotePosts=0,blocked=0,reason="configuration_closed",preserved=false;
 const receipt=()=>({...base,status:reason==="stopped_before_purchase"&&closed?"passed":"blocked",reason,loginVerified,sameTabFormVerified:formVerified,fixtureQuoteVerified:quoteVerified,existingIdentityPreserved:preserved,browserClosed:closed,loginPosts,quotePosts,blockedRequests:blocked});
 if(mode!=="synthetic-only"||!["new-one-year","existing-two-year"].includes(scenario)||!binding||typeof launch!=="function"||typeof consumePermit!=="function"||![null,"identity_mismatch","session_expired"].includes(fault))return receipt();
 const existing=scenario==="existing-two-year",client=clientFor(existing?2:1);
 try{
  if(await consumePermit()!==true){reason="permit_unavailable";return receipt();}
  reason="browser_launch_unverified";
  try{browser=await launch(binding);}catch(error){reason=classifyLaunchFailure(error);throw Error("held");}
  reason="browser_setup_unverified";
  const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
  let formOpened=false,quoteAllowed=false;
  await context.route("**/*",async route=>{
   const q=route.request(),url=q.url(),method=q.method();
   if(url===origin+"/login"&&method==="GET"&&q.isNavigationRequest()&&loginPosts===0)return route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:loginHtml});
   if(url===origin+"/session"&&method==="POST"&&q.resourceType()==="fetch"&&loginPosts===0){loginPosts++;return route.fulfill({status:200,body:"{}"});}
   if(url===origin+formPath&&method==="GET"&&q.isNavigationRequest()&&loginVerified&&!formOpened){formOpened=true;return route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:fault==="session_expired"?loginHtml:formHtml(existing,fault)});}
   if(url===origin+"/quote"&&method==="POST"&&q.resourceType()==="fetch"&&formVerified&&quoteAllowed&&quotePosts===0){quotePosts++;return route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:offerHtml(client.durationYears)});}
   blocked++;return route.abort();
  });
  const page=await context.newPage();
  const single=()=>context.pages().filter(p=>!p.isClosed()).length===1&&!page.isClosed();
  const facade={url:()=>{const u=new URL(page.url());return u.origin===origin?logical+u.pathname+u.search+u.hash:"about:blank";},locator:(...args)=>page.locator(...args),getByRole:(...args)=>page.getByRole(...args),evaluate:(...args)=>page.evaluate(...args)};
  reason="login_unverified";
  await page.goto(origin+"/login",{waitUntil:"domcontentloaded",timeout:20000});
  let balance=0;
  const auth=await authorizedLogin({page:facade,username:"fixture-user",password:"fixture-password",authorized:true,singlePage:single,observeDashboard:async()=>{for(let i=0;i<20;i++){const r=await inspectAvailableCredit(facade);if(r.status==="observed"){balance=r.balanceCents;return true;}await new Promise(r=>setTimeout(r,250));}return false;}});
  loginVerified=auth.authenticated===true&&loginPosts===1&&single();
  if(!loginVerified){reason="login_unverified";throw Error("held");}
  reason="form_unverified";
  await page.goto(origin+formPath,{waitUntil:"domcontentloaded",timeout:20000});
  if(!single()||page.url()!==origin+formPath||await page.locator('input[type="password"]').count()!==0)throw Error("held");
  const readField=async k=>{const v=await page.locator("#"+k).inputValue();return k==="durationYears"?parseInt(v,10):v;};
  const readProfile=async()=>Object.fromEntries(await Promise.all(["passport",...identity,...address,"startDate","durationYears"].map(async k=>[k,await readField(k)])));
  const prepared=existing?await prepareObservedExistingClient(facade,client,{authorized:true,singlePage:single}):await prepareClientForQuote(client,{enterDocument:(k,v)=>enterDocumentOnBlur(facade,k,v),waitForLookup:async(k,v)=>{await page.locator('#lookup[data-state="found"],#lookup[data-state="not_found"]').waitFor({state:"attached",timeout:5000});const state=await page.locator("#lookup").getAttribute("data-state");return {state,field:k,document:await readField(k),profile:await readProfile()};},writeField:(k,v)=>writeKnownField(facade,k,v),readProfile});
  preserved=!existing||await page.evaluate(()=>window.fixtureIdentityWrites())===0;
  const recheck=await recheckPreparedDossier(facade,client);
  formVerified=single()&&(existing?prepared.status==="existing_prepared_not_authorized":prepared.mode==="new")&&preserved&&recheck.status==="dossier_rechecked";
  if(!formVerified)throw Error("held");
  reason="quote_unverified";
  const button=page.getByRole("button",{name:"Fiyatları gör",exact:true});
  if(await button.count()!==1||!await button.isVisible()||!await button.isEnabled())throw Error("held");
  quoteAllowed=true;
  await button.click({timeout:5000});
  await page.locator("#offers table").waitFor({timeout:5000});
  const observed=await inspectQuoteStructure(facade);
  const selected=simulateSelection({startDateVerified:true,endDateVerified:true},{...observed,quotePerformed:true,purchasePerformed:false},{mode:"simulation",maxCents:100000,balanceCents:balance,approvedProducts:[{company:"GULF",product:"ECO"}]});
  quoteVerified=single()&&quotePosts===1&&selected.status==="candidate_identified"&&selected.candidate.cents===41400*client.durationYears&&selected.purchasePerformed===false;
  if(quoteVerified)reason="stopped_before_purchase";
 }catch{if(reason==="configuration_closed")reason="fixture_unavailable";}
 finally{if(browser)try{await browser.close();closed=true;}catch{reason="cleanup_unverified";}}
 return receipt();
}
