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
 const headerWords=["Şirket","Sigorta Şirketi","Firma","Ürün","Ürün Adı","Paket","Sigorta","Poliçe Fiyatı","Tahsilat","İşlem","İşlemler","Satın Al","Durum","Teminat","Plan","Şirket / Ürün"];
 const companies=["GIG","GIG SİGORTA","GULF","GULF SİGORTA","DEMİR","DEMİR SİGORTA","ANKARA","ANKARA SİGORTA","SOMPO","SOMPO SİGORTA"];
 const products=["ECO","EKONOMİK","GÜMÜŞ","ALTIN","PLATİN","STANDART","GOLD","SILVER","PREMIUM","PLUS","YSS","YABANCI SAĞLIK"];
 const known=(v,words)=>words.find(w=>norm(w)===norm(v))??null;
 const header=table.querySelector("thead tr")??table.querySelector("tr:has(th)");
 const headerCells=header?[...header.querySelectorAll(":scope > th,:scope > td")]:[];
 const headers=headerCells.map(c=>known(c.innerText,headerWords)??"other");
 const col=headers.indexOf("Tahsilat");
 const visibleRows=[...table.querySelectorAll("tbody tr")].filter(r=>r.getClientRects().length&&r.querySelector("td"));
 const rows=visibleRows.slice(0,60).map(r=>{
  const cells=[...r.querySelectorAll(":scope > td")];
  const descriptors=cells.map((c,index)=>{
   // Restrict commercial matching to exact known lines or complete known pairs.
   const lines=(c.innerText??"").split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
   const candidateCompanies=new Set(),candidateProducts=new Set();
   for(const line of lines){
    const company=known(line,companies),product=known(line,products);
    if(company)candidateCompanies.add(company);
    if(product)candidateProducts.add(product);
    for(const co of companies)for(const pr of products){
     if(norm(line)===norm(co+" "+pr)){candidateCompanies.add(co);candidateProducts.add(pr);}
    }
   }
   const controls=[...c.querySelectorAll("button,a,[role=button]")].filter(e=>e.getClientRects().length).slice(0,8).map(e=>{
    const attrs=[e.textContent,e.getAttribute("title"),e.getAttribute("aria-label")];
    const action=attrs.some(v=>norm(v)===norm("Satın Al"))?"Satın Al":null;
    const iconClasses=["fa-check","fa-check-circle","bi-check","bi-check-circle","text-success","btn-success","fa-times","bi-x","text-danger","btn-danger"];
    const icons=[...new Set([e,...e.querySelectorAll("i,span,svg")].flatMap(el=>[...el.classList].filter(x=>iconClasses.includes(x))))];
    return {tag:e.localName==="a"?"a":e.localName==="button"?"button":"role_button",action,disabled:e.matches(":disabled,[aria-disabled=true],.disabled"),icons};
   });
   return {column:index+1,companies:[...candidateCompanies],products:[...candidateProducts],controls};
  }).filter(c=>c.companies.length||c.products.length||c.controls.length);
  return {cells:cells.map((c,i)=>i===col?c.innerText:""),descriptors};
 });
 return {headers,rows:rows.map(r=>r.cells),descriptors:rows.map(r=>r.descriptors),truncated:visibleRows.length>60};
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
 return {visibleTableCount:raw.length,...summary,lowestObservedCents:raw.some(t=>t.truncated)?null:summary.lowestObservedCents,offerStructure:raw.filter(t=>t.headers.includes("Tahsilat")).map(t=>({headers:t.headers,truncated:t.truncated,rows:t.descriptors.map((columns,i)=>({row:i+1,columns}))}))};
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
