import { chromium } from "playwright-core";
import { reviewConfirmation } from "./confirmation-review.mjs";
import { expected as confirmationExpected,message as confirmationMessage } from "./confirmation-fixture.mjs";
import { unlink } from "node:fs/promises";
import { downloadPolicyPreview } from "./history-download.mjs";
import { previewHistoryMatch } from "./history-match.mjs";
import { inspectPolicyHistory } from "./inspect-history.mjs";
import { inspectAvailableCredit } from "./inspect-credit.mjs";
import { inspectQuoteStructure } from "./supervised-quote.mjs";
import assert from "node:assert/strict";
import { beginWidgetObservation,finishWidgetObservation } from "./widget-observation.mjs";
import { describeControls } from "./inspect-controls.mjs";
import { writeKnownField } from "./supervised-prepare.mjs";
import { enterDocumentOnBlur,observeLookupShape } from "./lookup-trigger.mjs";
import { loginForAuthorizedTest,previewQuote,recoverExistingPolicies } from "./adapter.mjs";

const origin="https://skylinegroupsigorta.com";
const fields=["passport","birthDate","firstName","lastName","gender","nationality","startDate","duration","province","district","address"];
const selectors={
 username:"#username",password:"#password",authenticatedMarker:"#logged-in",
 fields:Object.fromEntries(fields.map(k=>[k,{selector:"#"+k,kind:"fill"}])),
 quoteTable:"#quotes",quoteRows:"#quotes tbody tr",quoteCells:{product:".product",productIdAttribute:"data-id",productNameAttribute:"data-name",tahsilat:".amount",available:".available"},
 historyTable:"#history",historyRows:"#history tbody tr",historyCells:{policyNumber:".number",fullName:".name",start:".start",status:".status"},downloadButton:"a"
};
const login='<input id="username"><input id="password" type="password"><button onclick="location.href=\'/app/test-home\'">Giriş Yap</button>';
const quote='<form>'+fields.map(k=>'<input id="'+k+'">').join("")+'</form><button onclick="document.querySelector(\'#quotes\').hidden=false">Fiyatları gör</button><table id="quotes" hidden><tbody><tr><td class="product" data-id="1" data-name="GIG ECO">GIG ECO</td><td class="amount">828,00 ₺</td><td class="available">Available</td></tr><tr><td class="product" data-id="2" data-name="Demir ECO">Demir ECO</td><td class="amount">996 ₺</td><td class="available">Available</td></tr></tbody></table>';
const annual=[{policyNumber:"TEST-1",fullName:"TEST EXEMPLE",start:"2027-01-01",status:"Onaylandı"},{policyNumber:"TEST-2",fullName:"TEST EXEMPLE",start:"2028-01-01",status:"Onaylandı"}];
const history='<table id="history"><tbody>'+[...annual].reverse().map((p)=>'<tr><td class="number">'+p.policyNumber+'</td><td class="name">'+p.fullName+'</td><td class="start">'+p.start+'</td><td class="status">'+p.status+'</td><td><a download="test.pdf" href="data:application/pdf;base64,JVBERi0xLjcKc3ludGhldGljIGhlYWRlciBvbmx5">Download</a></td></tr>').join("")+'</tbody></table>';
const fixture={"/":"<main>Dashboard fixture</main>","/login":login,"/app/test-home":'<div id="logged-in">Test session</div>',"/app/ysSatinAlma":quote,"/app/policeIslemleri":history};
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({acceptDownloads:true,serviceWorkers:"block"});
 const unexpected=[];
 // ALL network requests are intercepted. No real Skyline traffic, credentials, or purchasing.
 await context.route("**/*",async route=>{
  const url=new URL(route.request().url());
  if(url.origin===origin&&route.request().method()==="GET"&&Object.hasOwn(fixture,url.pathname)){
   return route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:"<!doctype html><meta charset=utf-8>"+fixture[url.pathname]});
  }
  if(url.origin===origin&&url.pathname==="/favicon.ico")return route.fulfill({status:204});
  unexpected.push("blocked");return route.abort();
 });
 const page=await context.newPage();
 await loginForAuthorizedTest(page,selectors,{username:"TEST",password:"TEST"});
 const result=await previewQuote(page,selectors,{passport:"SYNTHETIC",birthDate:"2000-01-01",firstName:"TEST",lastName:"EXEMPLE",gender:"Male",nationality:"CM",startDate:"2027-01-01",durationYears:2,province:"TEST",district:"TEST",address:"TEST"},{nationalityOptions:{cm:"Kamerun"},approvedProducts:["GIG ECO","Demir ECO"],maxCents:100000,balanceCents:150000});
 assert.equal(result.purchasePerformed,false);assert.equal(result.offer.cents,82800);
 assert.equal(await page.locator("#duration").inputValue(),"2 yıl");
 assert.equal(await page.evaluate(()=>confirm("Synthetic purchase dialog")),false);
 // Observe the synthetic confirmation and verify existing safety still dismisses it.
 const confirmationEvent=page.waitForEvent("dialog",{timeout:5000});
 const confirmationResult=page.evaluate(text=>confirm(text),confirmationMessage);
 const dialog=await confirmationEvent;
 assert.equal(dialog.type(),"confirm");
 assert.equal(reviewConfirmation(dialog.message(),confirmationExpected).status,"matched_fixture");
 assert.equal(await confirmationResult,false);

 const files=await recoverExistingPolicies(page,selectors,annual);
 assert.deepEqual(files.map(f=>[f.year,f.policyNumber]),[[1,"TEST-1"],[2,"TEST-2"]]);
 assert.equal(unexpected.length,0);
 // Verify the inspection recognizes static labels but never exposes values or arbitrary DOM text.
 const inspectionPage=await context.newPage();
 await inspectionPage.setContent('<label>Pasaport No<input value="PRIVATE_TEST_VALUE" placeholder="Pasaport No"></label><div><span>Doğum Tarihi</span><input type="date"></div><label>PRIVATE_TEST_LABEL<input value="PRIVATE_TEST_VALUE" placeholder="PRIVATE_TEST_LABEL"></label><select><option>1 Yıl</option><option>PRIVATE_TEST_OPTION</option></select>');
 const metadata=await inspectionPage.locator("input,select").evaluateAll(describeControls);
 assert.deepEqual(metadata[0].labels,["Pasaport No"]);
 assert(metadata[1].nearbyLabels.includes("Doğum Tarihi"));
 assert.deepEqual(metadata[3].knownOptions,["1 Yıl"]);
 assert(!JSON.stringify(metadata).includes("PRIVATE_TEST"));
 assert.equal(await inspectionPage.locator(metadata[0].structuralPath).count(),1);
 // Test the observed blur trigger without any provider requests.
 await page.goto(origin+"/app/ysSatinAlma");
 await page.setContent('<label>Passport No<input id="lookup-doc"></label><label>Adı<input id="lookup-name"></label><label>Kimlik No<input id="lookup-kimlik"></label>');
 await page.locator("#lookup-doc").evaluate(e=>e.addEventListener("blur",()=>{document.querySelector("#lookup-name").value="SYNTHETIC_PRIVATE_NAME";}));
 assert.equal((await observeLookupShape(page)).firstName.nonempty,false);
 await enterDocumentOnBlur(page,"passport","SYNTHETIC_DOC");
 assert.equal((await observeLookupShape(page)).firstName.nonempty,true);
 assert.equal(await page.locator("#lookup-kimlik").inputValue(),"");
 assert(!JSON.stringify(await observeLookupShape(page)).includes("SYNTHETIC_PRIVATE_NAME"));
 await page.locator("body").evaluate(e=>e.insertAdjacentHTML("beforeend",'<label>Passport No<input></label>'));
 await assert.rejects(()=>enterDocumentOnBlur(page,"passport","SYNTHETIC_DOC"),/Ambiguous/);
 await page.setContent('<label>Adres<input></label><label>Poliçe Süresi<select><option>Seçiniz</option><option>1 Yıl</option><option>2 yıl</option></select></label>');
 await writeKnownField(page,"address","SYNTHETIC ADDRESS");
 await writeKnownField(page,"durationYears",2);
 assert.equal(await page.locator("input").inputValue(),"SYNTHETIC ADDRESS");
 await assert.rejects(()=>writeKnownField(page,"province","TEST"));
 await page.setContent('<label>Poliçe Süresi<select><option>1 Yıl</option></select></label>');
 await assert.rejects(()=>writeKnownField(page,"durationYears",2),/Missing or ambiguous/);
 // Native date controls and explicitly linked accessible autocomplete only.
 await page.setContent('<label>Doğum Tarihi<input type="date"></label><label>Başlama Tarihi<input type="date"></label>');
 await writeKnownField(page,"birthDate","2000-01-01");
 await writeKnownField(page,"startDate","2027-01-01");
 assert.equal(await page.locator("input").nth(1).inputValue(),"2027-01-01");
 await page.setContent('<label>Uyruğu<input aria-controls="country-list"></label><div id="country-list" role="listbox"><div role="option">Kamerun</div></div>');
 await page.getByRole("option").evaluate(e=>e.addEventListener("click",()=>{document.querySelector("input").value=e.textContent;e.parentElement.hidden=true;}));
 await writeKnownField(page,"nationality","Kamerun");
 await page.setContent('<label>Uyruğu<input></label>');
 await assert.rejects(()=>writeKnownField(page,"nationality","Kamerun"),/Unverified autocomplete list/);
 await page.setContent('<label>Doğum Tarihi<input class="form-control SECRET_CLASS" value="01.01.2000"></label><div>SECRET_NAME</div>');
 await page.evaluate(beginWidgetObservation);
 await page.locator("input").click();
 const observed=await page.evaluate(finishWidgetObservation,{expected:"2000-01-01",kind:"date"});
 assert.equal(observed.matches.length,1);
 assert.equal(observed.matches[0].format,"DMY");
 assert(observed.events.some(e=>e.event==="pointerdown"));
 assert(!JSON.stringify(observed).includes("SECRET"));
 assert(!JSON.stringify(observed).includes("2000"));
 // Observed DMY and local button-list structure.
 await page.setContent('<div><label>Doğum Tarihi<input class="form-control" placeholder="dd.MM.yyyy"></label></div><div><div><input class="form-control" placeholder="dd.MM.yyyy"></div><div><span>Poliçe Süresi</span><select><option>1 Yıl</option></select></div></div>');
 await writeKnownField(page,"birthDate","2000-01-01");
 await writeKnownField(page,"startDate","2027-01-01");
 assert.equal(await page.locator("input").nth(0).inputValue(),"01.01.2000");
 assert.equal(await page.locator("input").nth(1).inputValue(),"01.01.2027");
 await page.setContent('<div><span>Uyruğu</span><div><input class="form-control" type="text"><div><button class="list-group-item">Kamerun</button></div></div></div><div><button class="list-group-item">Kamerun</button></div>');
 await page.locator("button").first().evaluate(e=>e.addEventListener("click",()=>{e.parentElement.parentElement.querySelector("input").value=e.textContent;e.parentElement.hidden=true;}));
 await writeKnownField(page,"nationality","Kamerun");
 assert.equal(await page.locator("input").inputValue(),"Kamerun");
 // Province options may be uppercase and already visible without typing.
 await page.setContent('<div><span>İl</span><div><input class="form-control" type="text"><div><button class="list-group-item">KARABÜK</button></div></div></div>');
 await page.locator("button").evaluate(e=>e.addEventListener("click",()=>{e.parentElement.parentElement.querySelector("input").value=e.textContent;e.parentElement.hidden=true;}));
 await writeKnownField(page,"province","Karabük");
 assert.equal(await page.locator("input").inputValue(),"KARABÜK");
 await page.setContent('<table><thead><tr><th>Şirket</th><th>Ürün</th><th>Tahsilat</th><th>İşlem</th></tr></thead><tbody><tr><td>GULF SİGORTA</td><td>ECO</td><td>414,00 ₺</td><td><button title="Satın Al" class="btn-success"><i class="fa-check"></i></button></td></tr><tr><td>PRIVATE_UNKNOWN_NAME</td><td>PRIVATE_UNKNOWN_PRODUCT</td><td>498,00 ₺</td><td><button disabled>Satın Al</button></td></tr></tbody></table>');
 const quotes=await inspectQuoteStructure(page);
 assert.equal(quotes.lowestObservedCents,41400);
 assert.equal(quotes.eligibleOfferSelected,false);
 assert(quotes.offerStructure[0].rows[0].columns.some(c=>c.companies.includes("GULF SİGORTA")));
 assert(quotes.offerStructure[0].rows[0].columns.some(c=>c.controls.some(b=>b.action==="Satın Al"&&!b.disabled)));
 assert(!JSON.stringify(quotes).includes("PRIVATE_UNKNOWN"));
 // Read logo metadata without exposing raw URLs, unknown text or arbitrary attributes.
 await page.setContent('<table><thead><tr><th>Şirket</th><th>Tahsilat</th><th>Satın Al</th></tr></thead><tbody><tr><td><img alt="GIG ECO" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"><span title="PRIVATE_UNKNOWN"></span></td><td>414 ₺</td><td><button><svg width="10" height="10"></svg></button></td></tr></tbody></table>');
 const logoQuotes=await inspectQuoteStructure(page);
 assert(logoQuotes.offerStructure[0].rows[0].columns.some(c=>c.companies.includes("GIG")&&c.products.includes("ECO")&&c.sources.includes("image_alt")));
 assert(!JSON.stringify(logoQuotes).includes("PRIVATE_UNKNOWN"));
 assert(!JSON.stringify(logoQuotes).includes("base64"));
 await page.setContent('<table><thead><tr><th>Şirket</th><th>Tahsilat</th><th>Satın Al</th></tr></thead><tbody><tr><td><img alt="GULF ECO"></td><td>414 ₺</td><td><button title="Poliçe Kes">OK</button><button title="PRIVATE_UNKNOWN_TITLE">X</button></td></tr><tr><td><img alt="DEMİR SİGORTA"></td><td>813,40 ₺</td><td><button title="Satın Al">OK</button></td></tr></tbody></table>');
 const ranked=await inspectQuoteStructure(page);
 assert.equal(ranked.rankedOffers[0].company,"GULF");
 assert.equal(ranked.rankedOffers[0].product,"ECO");
 assert.equal(ranked.rankedOffers[1].product,null);
 assert.equal(ranked.rankedOffers[0].eligibility,"unverified");
 assert.equal(ranked.rankedOffers[0].recognizedPurchaseControls,0);
 assert(ranked.offerStructure[0].rows[0].columns.some(c=>c.controls.some(b=>b.title==="Poliçe Kes")));
 assert(!JSON.stringify(ranked).includes("PRIVATE_UNKNOWN_TITLE"));
 // User-observed exact titles: card must never count as credit, even when first.
 await page.setContent('<table><thead><tr><th>Şirket</th><th>Poliçe Fiyatı</th><th>İndirim</th><th>Tahsilat</th><th>Satın Al</th></tr></thead><tbody><tr><td><img alt="GULF ECO"></td><td>690 ₺</td><td>%40</td><td>414 ₺</td><td><button title="Kart ile öde">Card</button><button title="Kredi ile anında kes">Credit</button></td></tr><tr><td><img alt="DEMİR ECO"></td><td>600 ₺</td><td>%17</td><td>498 ₺</td><td><button disabled title="Kredi ile anında kes">Disabled</button><button title="Kart ile öde">Card</button></td></tr><tr><td><img alt="ANKARA ECO"></td><td>600 ₺</td><td>%17</td><td>498 ₺</td><td><button title="Kredi ile anında kesme">Other</button></td></tr></tbody></table>');
 const paymentModes=await inspectQuoteStructure(page);
 assert.equal(paymentModes.rankedOffers[0].recognizedPurchaseControls,1);
 assert.equal(paymentModes.rankedOffers[0].cardPaymentControls,1);
 assert.equal(paymentModes.rankedOffers[1].recognizedPurchaseControls,0);
 assert.equal(paymentModes.rankedOffers[2].recognizedPurchaseControls,0);
 assert.equal(paymentModes.eligibleOfferSelected,false);
 assert(paymentModes.rankedOffers.every(r=>r.eligibility==="unverified"));
 // Dashboard fixture: never read the credit request input or click submit.
 await page.goto(origin+"/");
 await page.setContent('<section><h3>Kredi Bilgileri</h3><div><span>Mevcut krediniz:</span> <span>2.081,72 ₺</span></div><form><label>Kredi miktarı<input value="999999"></label><button>Gönder</button></form></section><div>Other 777 ₺</div>');
 const credit=await inspectAvailableCredit(page);
 assert.equal(credit.balanceCents,208172);
 assert.equal(credit.creditRequestPerformed,false);
 await page.locator("section").evaluate(e=>e.insertAdjacentHTML("beforeend","<div>Mevcut krediniz: 5,00 ₺</div>"));
 assert.equal((await inspectAvailableCredit(page)).status,"balance_missing_or_ambiguous");
 await page.setContent('<section><h3>Kredi Bilgileri</h3><div>Mevcut krediniz: 0,00 ₺</div></section>');
 assert.equal((await inspectAvailableCredit(page)).balanceCents,0);
 assert.equal(unexpected.length,0);
 // Inspect exact two-row history header with a filter row before labels.
 await page.goto(origin+"/app/policeIslemleri");
 const historyHeaders=["Tür","ID","Poliçe No","Poliçe Sahibi","İlgili Kişi","Prim","Tahsilat","Poliçe Başlangıç","Oluşturma Tarihi","Şirket","Durum","Ödeme",""];
 await page.setContent('<table><thead><tr>'+historyHeaders.map(()=>'<th><input></th>').join("")+'</tr><tr>'+historyHeaders.map(h=>'<th>'+h+'</th>').join("")+'</tr></thead><tbody><tr><td>Yabancı Sağlık</td><td>PRIVATE_ID</td><td title="1234567890123">123456...</td><td>PRIVATE_AGENCY</td><td title="PRIVATE NAME">PRIVATE...</td><td>575 ₺</td><td>345 ₺</td><td>01-01-2027</td><td>01-12-2026</td><td>GIG</td><td>Onaylandı</td><td></td><td><button title="İndir"></button><button title="PRIVATE_TOOLTIP">PRIVATE_BUTTON</button></td></tr></tbody></table>');
 const historyReport=await inspectPolicyHistory(page);
 assert.equal(historyReport.visibleTableCount,1);
 assert.equal(historyReport.tables[0].layout,"observed_13_column_layout");
 assert.equal(historyReport.tables[0].headerRowCount,2);
 assert.equal(historyReport.tables[0].rowShapeVerified,true);
 assert.equal(historyReport.tables[0].valueShapes.policyNumber.titleCandidate,1);
 assert.equal(historyReport.tables[0].valueShapes.insuredName.titleCandidate,1);
 assert(historyReport.tables[0].columns[0].column===13);
 assert(historyReport.tables[0].columns[0].controls.some(c=>c.title==="İndir"));
 assert(!JSON.stringify(historyReport).includes("PRIVATE"));
 assert(!JSON.stringify(historyReport).includes("123456"));
 assert.equal(historyReport.downloadPerformed,false);
 // Match only independently supplied full values. CSS clipping is not data loss.
 const targetPolicy={policyNumber:"1234567890123",fullName:"TEST EXEMPLE",startDate:"2027-01-01"};
 await page.locator("tbody tr").first().evaluate(r=>{r.children[2].textContent="1234567890123";r.children[4].textContent="TEST EXEMPLE";});
 const match=await previewHistoryMatch(page,targetPolicy);
 assert.equal(match.status,"exact_visible_match");
 assert.equal(match.downloadPerformed,false);
 assert.equal(match.documentContentVerified,false);
 assert(!JSON.stringify(match).includes(targetPolicy.policyNumber));
 assert(!JSON.stringify(match).includes(targetPolicy.fullName));
 assert.equal((await previewHistoryMatch(page,{...targetPolicy,fullName:"OTHER NAME"})).status,"policy_mismatch");
 assert.equal((await previewHistoryMatch(page,{...targetPolicy,startDate:"2028-01-01"})).status,"policy_mismatch");
 assert.equal((await previewHistoryMatch(page,{...targetPolicy,policyNumber:"999999999"})).status,"policy_not_visible");
 await page.locator("tbody").evaluate(e=>e.append(e.firstElementChild.cloneNode(true)));
 assert.equal((await previewHistoryMatch(page,targetPolicy)).status,"ambiguous_policy_period");
 await page.locator("tbody tr").last().evaluate(e=>{e.children[7].textContent="01-01-2028";e.children[1].textContent="SECOND_PRIVATE_ID";});
 const sharedFirst=await previewHistoryMatch(page,targetPolicy);
 const sharedSecond=await previewHistoryMatch(page,{...targetPolicy,startDate:"2028-01-01"});
 assert.equal(sharedFirst.status,"exact_visible_match");
 assert.equal(sharedSecond.status,"exact_visible_match");
 assert.equal(sharedFirst.numberMatches,2);
 assert.equal(sharedFirst.periodMatches,1);
 assert.equal(sharedSecond.periodMatches,1);
 assert.equal((await previewHistoryMatch(page,{...targetPolicy,startDate:"2029-01-01"})).status,"policy_period_not_visible");
 await page.locator("tbody tr").last().evaluate(e=>e.children[4].textContent="OTHER NAME");
 assert.equal((await previewHistoryMatch(page,{...targetPolicy,startDate:"2028-01-01"})).status,"policy_mismatch");
 await page.locator("tbody tr").last().evaluate(e=>e.remove());
 // Test explicit consent, exact row recheck, and a synthetic PDF download only.
 await page.locator('button[title="İndir"]').evaluate(b=>b.addEventListener("click",()=>{
  const a=document.createElement("a");
  a.href="data:application/pdf;base64,"+btoa("%PDF-1.7\nsynthetic fixture\n%%EOF\n");
  a.download="synthetic.pdf";
  document.body.append(a);a.click();a.remove();
 }));
 assert.equal((await downloadPolicyPreview(page,targetPolicy,async()=>"STOP")).reason,"operator_cancelled");
 assert.equal((await downloadPolicyPreview(page,{...targetPolicy,fullName:"OTHER NAME"},async()=>"TELECHARGER")).reason,"policy_mismatch");
 const changed=await downloadPolicyPreview(page,targetPolicy,async()=>{
  await page.locator("tbody tr").first().evaluate(r=>r.children[10].textContent="İptal");
  return "TELECHARGER";
 });
 assert.equal(changed.reason,"match_changed");
 await page.locator("tbody tr").first().evaluate(r=>r.children[10].textContent="Onaylandı");
 const saved=await downloadPolicyPreview(page,targetPolicy,async()=>"TELECHARGER");
 assert.equal(saved.status,"downloaded_pending_content_review");
 assert.equal(saved.documentContentVerified,false);
 assert.equal(saved.uploadedToIfSigorta,false);
 assert.equal(saved.purchasePerformed,false);
 assert(saved.pdfEnvelopeVerified);
 await unlink(new URL(saved.localFile,import.meta.url));
 await page.locator("thead tr").last().evaluate(e=>e.children[4].textContent="Unknown");
 assert.equal((await inspectPolicyHistory(page)).tables[0].layout,"unrecognized_header");
 assert.equal(unexpected.length,0);
 await context.close();
 console.log("IF AUTO Chromium smoke: simulated login, two-year quote, dialog dismissal and annual downloads passed. No provider requests.");
}finally{await browser.close();}
