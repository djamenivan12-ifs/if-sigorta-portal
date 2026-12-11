import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,open,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {createSyntheticPolicyPdf,verifySyntheticPolicyPdf} from "./if-auto-synthetic-policies.mjs";
import {reviewConfirmation} from "../../workers/skyline/confirmation-review.mjs";
import {reconcileSyntheticDebit} from "../../workers/skyline/synthetic-debit-review.mjs";
import {previewHistoryMatch} from "../../workers/skyline/history-match.mjs";
import {downloadPolicyPreview} from "../../workers/skyline/history-download.mjs";
const require=createRequire(new URL("../../workers/skyline/package.json",import.meta.url));
const {chromium}=require("playwright-core");
const origin="https://if-auto-fixture.invalid",historyOrigin="https://skylinegroupsigorta.com";
const workerRoot=new URL("../../workers/skyline/",import.meta.url);
const headers=["Tür","ID","Poliçe No","Poliçe Sahibi","İlgili Kişi","Prim","Tahsilat","Poliçe Başlangıç","Oluşturma Tarihi","Şirket","Durum","Ödeme",""];
const html=body=>"<!doctype html><meta charset=utf-8>"+body;
async function exclusive(file,value){
 const h=await open(file,"wx",0o600);
 try{await h.writeFile(JSON.stringify(value)+"\n");await h.sync();}finally{await h.close();}
}
const parse=async path=>JSON.parse(await readFile(path,"utf8"));
const hash=b=>createHash("sha256").update(b).digest("hex");
// CI-only Chromium exercise. Inputs are the existing fixed synthetic SQL
// intent and fake contract fixture. No production client, browser session,
// provider credentials, real URL for purchase or live provider network.
export async function browserIssuanceFixture({intent,expected,message,targets,fault="response_lost"}){
 assert.equal(process.env.IF_AUTO_BROWSER_FIXTURE,"1");
 assert.equal(intent.environment,"isolated_accounting_fixture");
 assert.equal(intent.state,"uncertain");
 assert.equal(intent.costCents,82800);
 assert.equal(expected.fullName,"TEST EXEMPLE");
 assert.equal(expected.cents,intent.costCents);
 assert.equal(expected.period,"01.01.2027 - 01.01.2029");
 assert.equal(targets.length,2);
 for(const t of targets){assert.equal(t.fullName,"TEST EXEMPLE");assert.equal(t.documentId,"TEST123");assert.equal(t.policyNumber,"TEST-SHARED-REF");}
 assert(["response_lost","bad_confirmation"].includes(fault));
 const root=await mkdtemp(join(tmpdir(),"if-auto-browser-issuance-"));
 const authorization=join(root,"worker-intent.json"),debitPath=join(root,"provider-debit.json");
 const downloads=[],unexpected=[];
 let browser,posts=0,accepted=0,dismissed=0;
 const proof={environment:"synthetic_provider_memory",purchasePerformed:false,providerContacted:false,confirmationMessage:message,creditBeforeCents:150000,creditAfterCents:67200,debitCents:82800,debitReference:"TEST-DEBIT-3",referenceSource:"synthetic_debit_transaction"};
 try{
  const annual=await Promise.all(targets.map(createSyntheticPolicyPdf));
  browser=await chromium.launch({headless:true,args:["--host-resolver-rules=MAP * ~NOTFOUND","--disable-background-networking"]});
  const context=await browser.newContext({acceptDownloads:true,serviceWorkers:"block"});
  const shown=fault==="bad_confirmation"?message.replace("828,00","829,00"):message;
  const button=html('<button id="fixture-issue">SOUSCRIPTION FICTIVE UNIQUEMENT</button><output id="result"></output><script>document.querySelector("button").onclick=async()=>{if(!confirm('+JSON.stringify(shown)+')){document.querySelector("output").textContent="cancelled";return;}try{const r=await fetch("/fixture-debit",{method:"POST",body:"TEST-ONLY"});document.querySelector("output").textContent=r.ok?"accepted":"blocked";}catch{document.querySelector("output").textContent="unknown";}}</script>');
  // Every browser request is intercepted; allow only exact synthetic actions.
  // History uses the real-origin-shaped URL solely to exercise the existing
  // read-only locator. It is fulfilled from memory, never sent to Skyline.
  await context.route("**/*",async route=>{
   const url=new URL(route.request().url()),method=route.request().method();
   const fail=()=>{unexpected.push("blocked");return route.abort();};
   if(url.href===origin+"/fixture-quote"&&method==="GET")return route.fulfill({contentType:"text/html; charset=utf-8",body:button});
   if(url.href===origin+"/fixture-debit"&&method==="POST"){
    posts++;
    if(route.request().postData()!=="TEST-ONLY"||!accepted)return fail();
    try{
     assert.deepEqual(await parse(authorization),{mode:"synthetic_only",state:"uncertain",consumed:true,costCents:82800});
     await exclusive(debitPath,proof);
    }catch{return route.fulfill({status:409,body:"blocked"});}
    // Simulated provider has committed the debit, but browser sees no response.
    return route.abort();
   }
   if(url.href===historyOrigin+"/app/policeIslemleri"&&method==="GET"){
    try{await parse(debitPath);}catch{return route.fulfill({status:409,body:"no fixture debit"});}
    const table="<table><thead><tr>"+headers.map(h=>"<th>"+h+"</th>").join("")+"</tr></thead><tbody>"+targets.map((t,i)=>"<tr>"+["Yabancı Sağlık","TEST-"+(i+1),t.policyNumber,"TEST AGENCY",t.fullName,"690 ₺","414 ₺",t.startDate,"2026-12-11","GULF","Onaylandı","",'<button title="İndir" onclick="const a=document.createElement(\'a\');a.href=\'/fixture-annual/'+(i+1)+'.pdf\';a.download=\'synthetic.pdf\';a.click()">Download</button>'].map(c=>"<td>"+c+"</td>").join("")+"</tr>").join("")+"</tbody></table>";
    return route.fulfill({contentType:"text/html; charset=utf-8",body:html(table)});
   }
   const m=url.origin===historyOrigin&&/^\/fixture-annual\/([12])\.pdf$/u.exec(url.pathname);
   if(m&&method==="GET"&&!url.search){
    try{await parse(debitPath);}catch{return fail();}
    return route.fulfill({contentType:"application/pdf",headers:{"Content-Disposition":"attachment; filename=synthetic.pdf"},body:annual[Number(m[1])-1]});
   }
   if((url.origin===origin||url.origin===historyOrigin)&&url.pathname==="/favicon.ico"&&method==="GET")return route.fulfill({status:204});
   return fail();
  });
  let page=await context.newPage();
  await page.goto(origin+"/fixture-quote");
  // Persist uncertainty and consumption BEFORE the one permitted synthetic click.
  await exclusive(authorization,{mode:"synthetic_only",state:"uncertain",consumed:true,costCents:82800});
  page.on("dialog",async dialog=>{
   if(page.url()!==origin+"/fixture-quote"||dialog.type()!=="confirm"||reviewConfirmation(dialog.message(),expected).status!=="matched_fixture"||accepted!==0){dismissed++;await dialog.dismiss();return;}
   accepted++;await dialog.accept();
  });
  await page.locator("#fixture-issue").click();
  await page.waitForFunction(()=>["unknown","cancelled"].includes(document.querySelector("output").textContent));
  if(fault==="bad_confirmation"){
   assert.equal(dismissed,1);assert.equal(accepted,0);assert.equal(posts,0);
   await assert.rejects(()=>readFile(debitPath),e=>e.code==="ENOENT");
   assert.equal(unexpected.length,0);
   return {status:"blocked",reason:"confirmation_mismatch",purchasePerformed:false,providerContacted:false};
  }
  assert.equal(accepted,1);assert.equal(posts,1);
  assert.equal(await page.locator("#result").innerText(),"unknown");
  await page.close();
  // New page, read-only recovery. No second click. Provider evidence comes
  // from its separate fixture journal, not the failed browser response.
  const evidence=await parse(debitPath);
  const reconciled=reconcileSyntheticDebit(intent,expected,evidence);
  assert.equal(reconciled.status,"synthetic_debit_matched");
  page=await context.newPage();
  await page.goto(historyOrigin+"/app/policeIslemleri");
  const files=[];
  for(const target of targets){
   const m=await previewHistoryMatch(page,target);
   assert.equal(m.status,"exact_visible_match");assert.equal(m.numberMatches,2);assert.equal(m.periodMatches,1);
   const dl=await downloadPolicyPreview(page,target,async()=>"TELECHARGER");
   assert.equal(dl.status,"downloaded_pending_content_review");
   const saved=new URL(dl.localFile,workerRoot);downloads.push(saved);
   const bytes=await readFile(saved);
   await verifySyntheticPolicyPdf(bytes,target);
   files.push(bytes);
  }
  assert.equal(new Set(files.map(hash)).size,2);
  assert.equal(posts,1);assert.equal(unexpected.length,0);
  return {status:"synthetic_browser_recovered",proof:reconciled,files,purchasePerformed:false,providerContacted:false,simulatedClicks:1};
 }finally{
  await browser?.close();
  await Promise.all(downloads.map(p=>rm(p,{force:true})));
  await rm(root,{recursive:true,force:true});
 }
}
