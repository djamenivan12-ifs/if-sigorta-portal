import { isFormUrl } from "./inspection-target.mjs";
import { parseTahsilat } from "./rules.mjs";

// Quote only. No purchase controls, no identity data, no response bodies.
// Only numeric Tahsilat and known header labels are exported. Rows are anonymous.
export function summarizeQuoteTables(tables){
 const results=[];
 for(const table of tables){
  if(!Array.isArray(table.headers)||!Array.isArray(table.rows))continue;
  const normalize=v=>String(v??"").trim().replace(/\s+/g," ").toLocaleLowerCase("tr");
  const headers=table.headers.map(normalize);
  const indices=headers.flatMap((v,i)=>v==="tahsilat"?[i]:[]);
  if(indices.length!==1)continue;
  const col=indices[0];
  const rows=table.rows.map((cells,index)=>{
   if(cells.length!==headers.length)return {row:index+1,valid:false};
   try{return {row:index+1,valid:true,cents:parseTahsilat(cells[col])};}
   catch{return {row:index+1,valid:false};}
  });
  results.push({rowCount:rows.length,rows});
 }
 const usable=results.length===1&&results[0].rows.length>0&&results[0].rows.every(r=>r.valid);
 return {tables:results,lowestObservedCents:usable?Math.min(...results[0].rows.map(r=>r.cents)):null,eligibleOfferSelected:false};
}

// Fixed commercial vocabulary only. Unknown labels are not guessed or exported.
export function describeOfferTable(table){
 const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/g," ").toLocaleUpperCase("tr");
 const headerWords=["Şirket","Sigorta Şirketi","Firma","Ürün","Ürün Adı","Paket","Sigorta","Poliçe Fiyatı","İndirim","Tahsilat","İşlem","İşlemler","Satın Al","Durum","Teminat","Plan","Şirket / Ürün"];
 const companies=["GIG","GIG SİGORTA","GULF","GULF SİGORTA","DEMİR","DEMİR SİGORTA","ANKARA","ANKARA SİGORTA","SOMPO","SOMPO SİGORTA"];
 const products=["ECO","EKONOMİK","GÜMÜŞ","ALTIN","PLATİN","STANDART","GOLD","SILVER","PREMIUM","PLUS","YSS","YABANCI SAĞLIK"];
 const known=(v,words)=>words.find(w=>norm(w)===norm(v))??null;
 const header=table.querySelector("thead tr")??table.querySelector("tr:has(th)");
 const headerCells=header?[...header.querySelectorAll(":scope > th,:scope > td")]:[];
 const headers=headerCells.map(c=>known(c.innerText,headerWords)??"other");
 const col=headers.indexOf("Tahsilat");
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible";
 const visibleRows=[...table.querySelectorAll("tbody tr")].filter(r=>r.closest("table")===table&&visible(r)&&r.querySelector("td"));
 let controlsTruncated=false;
 const rows=visibleRows.slice(0,60).map(r=>{
  const cells=[...r.querySelectorAll(":scope > td")];
  const descriptors=cells.map((c,index)=>{
   // Match public commercial vocabulary only inside company/product columns.
   // Logos and tooltips can carry names even when innerText is empty.
   const candidateCompanies=new Set(),candidateProducts=new Set();
   const sources=new Set();
   const isCommercial=["Şirket","Sigorta Şirketi","Firma","Ürün","Ürün Adı","Paket","Sigorta","Plan","Şirket / Ürün"].includes(headers[index]);
   const images=[...c.querySelectorAll("img")].slice(0,12);
   const fold=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replaceAll("ı","i");
   const words=v=>fold(v).replace(/[^a-z0-9]+/g," ").trim().split(/\s+/).filter(Boolean);
   const aliases={GIG:["gig"],GULF:["gulf"],DEMİR:["demir"],ANKARA:["ankara"],SOMPO:["sompo"]};
   const identify=(v,source)=>{
    if(!v||String(v).length>500)return;
    const tokens=words(v);
    let found=false;
    for(const [co,names] of Object.entries(aliases))if(names.some(n=>tokens.includes(n))){candidateCompanies.add(co);found=true;}
    for(const pr of products){
     const p=words(pr).join(" ");
     if((" "+tokens.join(" ")+" ").includes(" "+p+" ")){candidateProducts.add(pr);found=true;}
    }
    // Preserve exact labelled company names for existing consumers.
    const exact=known(v,companies);
    if(exact){candidateCompanies.delete(Object.keys(aliases).find(co=>fold(exact).startsWith(fold(co))));candidateCompanies.add(exact);found=true;}
    if(found)sources.add(source);
   };
   if(isCommercial){
    for(const line of (c.innerText??"").split(/\r?\n/))identify(line,"text");
    for(const el of [c,...c.querySelectorAll("[title],[aria-label],img")].slice(0,40)){
     identify(el.getAttribute("title"),"title");
     identify(el.getAttribute("aria-label"),"aria_label");
     if(el.localName==="img"){
      identify(el.getAttribute("alt"),"image_alt");
      // Only inspect basename tokens; never export the path, host or URL.
      const src=el.getAttribute("src")??"";
      if(src&&!src.startsWith("data:"))try{
       const basename=decodeURIComponent(new URL(src,document.baseURI).pathname.split("/").at(-1)??"");
       identify(basename.replace(/\.[a-z0-9]+$/i,""),"image_filename");
      }catch{}
     }
    }
   }
   const visibleControls=[...c.querySelectorAll("button,a,[role=button]")].filter(visible);
   if(visibleControls.length>8)controlsTruncated=true;
   const controls=visibleControls.slice(0,8).map(e=>{
    const attrs=[e.textContent,e.getAttribute("title"),e.getAttribute("aria-label")];
    const actionLabels=["Kredi ile anında kes","Kart ile öde","Satın Al","Poliçe Satın Al","Poliçe Kes","Poliçe Kesimi","Poliçe Oluştur","Poliçeleştir","Onayla","Onay","Satın Alma","Teklif Al","Teklif Oluştur","Teklif","Detay","Detaylar","Detay Gör","Detayları Gör","Bilgi","Görüntüle","İndir","PDF","Teminat","Teminatlar","Teminat Detayları","Yazdır","Hesapla","Fiyat Al","Sorgula","Yenile","İptal","Satın Alınamaz","Satın Alınabilir","Poliçe Kesilemez","Başarılı","Hata","Uyarı"];
    const title=known(e.getAttribute("title"),actionLabels);
    // Observed native tooltips distinguish credit issue from card payment.
    // Count only an exact title on a native button, never color or row position.
    const paymentMode=e.localName==="button"&&title==="Kredi ile anında kes"?"agency_credit":e.localName==="button"&&title==="Kart ile öde"?"card":null;
    const action=paymentMode==="agency_credit"?"Kredi ile anında kes":paymentMode==="card"?"Kart ile öde":attrs.some(v=>norm(v)===norm("Satın Al"))?"Satın Al":null;
    const labelMatches=[...new Set(attrs.map(v=>known(v,actionLabels)).filter(Boolean))];
    // Safe title diagnostics: allowlisted Turkish UI words only, no arbitrary text.
    const safeWords=new Set(actionLabels.flatMap(v=>words(v)).concat(["yss","sigorta","satin","alma","al","icin","tiklayin","tikla","tiklayiniz","olusturmak","kesmek","yap","yapmak","duzenle","duzenlemek","goster","gostermek","bak","incele","incelemek","gonder","gondermek","tekrar","yukle","dokuman","dokumani","belge","belgesi","goruntule","goruntulemek","bilgileri","odeme","kredi","krediyle","bayi","kredisinden","uygun","degil","mevcut","yok","var","baslat","baslatmak","devam","et","edilebilir","edilemez","islem","islemi","yapilamaz","yapilabilir"]));
    const titleTokens=words(e.getAttribute("title"));
    const safeTitleTokens=titleTokens.length>0&&titleTokens.length<=12&&titleTokens.every(w=>safeWords.has(w))?titleTokens:[];
    const iconClasses=["fa-check","fa-check-circle","bi-check","bi-check-circle","text-success","btn-success","fa-times","bi-x","text-danger","btn-danger"];
    const icons=[...new Set([e,...e.querySelectorAll("i,span,svg")].flatMap(el=>[...el.classList].filter(x=>iconClasses.includes(x))))];
    return {tag:e.localName==="a"?"a":e.localName==="button"?"button":"role_button",action,title,paymentMode,labelMatches,safeTitleTokens,disabled:e.matches(":disabled,[aria-disabled=true],.disabled"),icons,hasSvg:!!e.querySelector("svg"),hasImage:!!e.querySelector("img"),hasTitle:e.hasAttribute("title"),hasAriaLabel:e.hasAttribute("aria-label")};
   });
   return {column:index+1,companies:[...candidateCompanies],products:[...candidateProducts],sources:[...sources],imageCount:isCommercial?images.length:0,controls};
  }).filter(c=>c.companies.length||c.products.length||c.controls.length||c.imageCount);
  return {cells:cells.map((c,i)=>i===col?c.innerText:""),descriptors};
 });
 return {headers,rows:rows.map(r=>r.cells),descriptors:rows.map(r=>r.descriptors),truncated:visibleRows.length>60||controlsTruncated};
}

// Diagnostic ranking only; observed price is not a purchase authorization.
export function rankRecognizedOffers(summary,structure){
 if(summary.tables.length!==1||structure.length!==1||structure[0].truncated)return [];
 const table=summary.tables[0],detail=structure[0];
 if(table.rows.length!==detail.rows.length)return [];
 const canonical=v=>v.replace(/ SİGORTA$/u,"");
 return table.rows.flatMap((price,i)=>{
  if(!price.valid||detail.rows[i].row!==price.row)return [];
  const columns=detail.rows[i].columns;
  const companies=[...new Set(columns.flatMap(c=>c.companies.map(canonical)))];
  const products=[...new Set(columns.flatMap(c=>c.products))];
  const controls=columns.filter(c=>detail.headers[c.column-1]==="Satın Al").flatMap(c=>c.controls);
  return [{row:price.row,cents:price.cents,company:companies.length===1?companies[0]:null,product:products.length===1?products[0]:null,recognizedPurchaseControls:controls.filter(c=>!c.disabled&&c.paymentMode==="agency_credit").length,cardPaymentControls:controls.filter(c=>!c.disabled&&c.paymentMode==="card").length,eligibility:"unverified"}];
 }).sort((a,b)=>a.cents-b.cents||a.row-b.row);
}
export async function inspectQuoteStructure(page){
 if(!isFormUrl(page.url()))throw Error("Unexpected quote page");
 // Only visible semantic tables and exact known header; cap rows and cells.
 const tables=page.locator("table:visible");
 const tableCount=await tables.count();
 if(tableCount>12)throw Error("Too many visible tables");
 // evaluate each table separately to keep the browser-side helper self-contained.
 const raw=[];
 for(let i=0;i<tableCount;i++)raw.push(await tables.nth(i).evaluate(describeOfferTable));
 const summary=summarizeQuoteTables(raw);
 if(!isFormUrl(page.url()))throw Error("Unexpected quote page");
 const offerStructure=raw.filter(t=>t.headers.includes("Tahsilat")).map(t=>({headers:t.headers,truncated:t.truncated,rows:t.descriptors.map((columns,i)=>({row:i+1,columns}))}));
 return {visibleTableCount:raw.length,...summary,lowestObservedCents:raw.some(t=>t.truncated)?null:summary.lowestObservedCents,offerStructure,rankedOffers:rankRecognizedOffers(summary,offerStructure)};
}
export async function requestSupervisedQuote(page,report,ask){
 if(!report?.startDateVerified||report.quotePerformed||report.purchasePerformed)throw Error("Unverified preparation");
 if(report.endDateDetected&&!report.endDateVerified)throw Error("End date differs or is not verified");
 if(await ask("Confirmez visuellement identité, adresse, durée et dates. Si le dossier de test est autorisé pour un devis, tapez DEVIS. Sinon STOP. ")!=="DEVIS")return {quotePerformed:false,purchasePerformed:false};
 if(!isFormUrl(page.url()))throw Error("Unexpected quote page");
 const button=page.getByRole("button",{name:/^Fiyatları\s+[Gg]ör$/u});
 if(await button.count()!==1||!await button.isVisible()||!await button.isEnabled())throw Error("Quote button not verified");
 await button.click({timeout:10000});
 if(await ask("Lorsque les offres sont affichées, tapez OK. Ne cliquez sur aucun bouton d’achat. ")!=="OK")throw Error("Quote observation cancelled");
 return {quotePerformed:true,purchasePerformed:false,endDateManuallyConfirmed:!report.endDateVerified,...await inspectQuoteStructure(page)};
}
