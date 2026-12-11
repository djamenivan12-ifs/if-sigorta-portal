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
export async function inspectQuoteStructure(page){
 if(!isFormUrl(page.url()))throw Error("Unexpected quote page");
 // Only visible semantic tables and exact known header; cap rows and cells.
 const raw=await page.locator("table:visible").evaluateAll(tables=>tables.slice(0,12).map(t=>{
  const header=t.querySelector("thead tr")??t.querySelector("tr:has(th)");
  const headers=header?[...header.querySelectorAll("th,td")].map(c=>c.innerText.trim().toLocaleLowerCase("tr")==="tahsilat"?"Tahsilat":"other"):[];
  const col=headers.indexOf("Tahsilat");
  const rows=[...t.querySelectorAll("tbody tr")].filter(r=>r.getClientRects().length&&r.querySelector("td")).slice(0,60).map(r=>[...r.querySelectorAll(":scope > td")].map((c,i)=>i===col?c.innerText:""));
  return {headers,rows};
 }));
 const summary=summarizeQuoteTables(raw);
 if(!isFormUrl(page.url()))throw Error("Unexpected quote page");
 return {visibleTableCount:raw.length,...summary};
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
