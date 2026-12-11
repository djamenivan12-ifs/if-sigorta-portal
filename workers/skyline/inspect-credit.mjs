// Read-only inspection of the dashboard. Never submit the credit request form.
export function parseAvailableCredit(value){
 const match=/^((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?)\s*(?:₺|TL|TRY)$/iu.exec(String(value??"").trim());
 if(!match||(/\./.test(match[1])&&!/,/.test(match[1])))throw Error("Ambiguous dashboard balance");
 const [whole,frac="00"]=match[1].replaceAll(".","").split(",");
 const cents=Number(whole)*100+Number(frac);
 if(!Number.isSafeInteger(cents)||cents<0)throw Error("Invalid dashboard balance");
 return cents;
}
export function isCreditDashboard(url){
 try{const u=new URL(url);return u.origin==="https://skylinegroupsigorta.com"&&u.pathname==="/"&&!u.search&&!u.hash;}catch{return false;}
}
// Browser-side function returns only a narrowly scoped amount, or a fixed failure code.
export function observeCreditCard(){
 const clean=v=>String(v??"").trim().replace(/\s+/g," ");
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible";
 const elems=[...document.querySelectorAll("body *")].filter(e=>visible(e)&&!e.matches("script,style,input,select,textarea,button"));
 const exact=(e,re)=>re.test(clean(e.innerText));
 const smallest=(re)=>elems.filter(e=>exact(e,re)&&![...e.children].some(c=>visible(c)&&exact(c,re)));
 const headings=smallest(/^Kredi Bilgileri$/u);
 const label=/^Mevcut krediniz\s*:?\s*$/iu;
 const rowPattern=/^Mevcut krediniz\s*:?\s*((?:\d[\d.,]*)\s*(?:₺|TL|TRY))$/iu;
 if(headings.length!==1)return {status:"heading_missing_or_ambiguous",headingCount:headings.length};
 const rows=smallest(rowPattern);
 // Require a small shared section with the exact heading and the matching row.
 const scoped=rows.filter(row=>{
  let el=row.parentElement;
  for(let depth=0;el&&depth<7&&el!==document.body;depth++,el=el.parentElement){
   if(el.contains(headings[0]))return clean(el.innerText).length<=1500&&!el.matches("html,body");
  }
  return false;
 });
 if(scoped.length!==1)return {status:"balance_missing_or_ambiguous",labelCount:smallest(label).length,rowCount:scoped.length};
 const amount=rowPattern.exec(clean(scoped[0].innerText))[1];
 return {status:"observed",amount};
}
export async function inspectAvailableCredit(page){
 if(!isCreditDashboard(page.url()))return {status:"unexpected_dashboard_route",balanceCents:null,creditRequestPerformed:false};
 const result=await page.evaluate(observeCreditCard);
 if(!isCreditDashboard(page.url()))return {status:"dashboard_changed",balanceCents:null,creditRequestPerformed:false};
 if(result.status!=="observed")return {...result,balanceCents:null,creditRequestPerformed:false};
 try{return {status:"observed",source:"Mevcut krediniz",balanceCents:parseAvailableCredit(result.amount),observedAt:new Date().toISOString(),creditRequestPerformed:false,purchasePerformed:false};}
 catch{return {status:"invalid_balance_format",balanceCents:null,creditRequestPerformed:false};}
}
