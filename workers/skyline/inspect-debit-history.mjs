// Discovery only: no transaction values, references, arbitrary labels, URLs,
// account identities or raw HTML leave the browser. No click or network request.
export function isDebitInspectionRoute(raw){
 try{const u=new URL(raw);return u.origin==="https://skylinegroupsigorta.com"&&!u.username&&!u.password&&!u.search&&!u.hash&&(u.pathname==="/"||/^\/app\/[A-Za-z0-9_-]{1,80}\/?$/u.test(u.pathname));}catch{return false;}
}
export function describeDebitHistory(){
 const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleUpperCase("tr");
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible";
 const headings=["Kredi Bilgileri","Kredi Hareketleri","Kredi İşlemleri","Hesap Hareketleri","Cari Hesap","Cari Hareketler","Ödeme Geçmişi","İşlem Geçmişi","Tahsilat Geçmişi","Finansal İşlemler"];
 const labels={
  transactionReference:["İşlem No","İşlem Numarası","İşlem ID","Referans No","Referans Numarası","Dekont No","Hareket No","Fiş No"],
  policyReference:["Poliçe No","Poliçe Numarası"],
  amount:["Tutar","İşlem Tutarı","Borç","Alacak","Tahsilat","Prim","Ödeme Tutarı"],
  timestamp:["Tarih","İşlem Tarihi","Oluşturma Tarihi","Saat"],
  balance:["Bakiye","Kalan Bakiye","Kredi","Mevcut Kredi","Önceki Bakiye","Sonraki Bakiye"],
  description:["Açıklama","İşlem Tipi","İşlem Türü","Tür","Durum"]
 };
 const recognized=(text,allow)=>allow.find(v=>norm(v)===norm(text))??null;
 const elements=[...document.querySelectorAll("h1,h2,h3,h4,h5,h6,[role=heading],a,button")].filter(visible);
 const headingsObserved=[...new Set(elements.map(e=>recognized(e.innerText,headings)).filter(Boolean))];
 const tables=[...document.querySelectorAll("table")].filter(visible);
 if(tables.length>12)return {status:"too_many_tables",headings:headingsObserved,tableCount:tables.length,tables:[]};
 const descriptions=tables.map(table=>{
  const rows=[...table.querySelectorAll("thead tr")].filter(r=>r.closest("table")===table&&visible(r)&&!r.querySelector("input,select,textarea"));
  if(rows.length!==1)return {status:"header_ambiguous",categories:[],visibleRows:null};
  const cells=[...rows[0].querySelectorAll(":scope > th,:scope > td")];
  if(cells.length>30||cells.some(c=>c.colSpan!==1||c.rowSpan!==1))return {status:"unsupported_header",categories:[],visibleRows:null};
  const categories=[];
  for(const [i,c] of cells.entries())for(const [category,allow] of Object.entries(labels)){
   const label=recognized(c.innerText,allow);
   if(label)categories.push({column:i+1,category,label});
  }
  const body=[...table.querySelectorAll("tbody tr")].filter(r=>r.closest("table")===table&&visible(r)&&r.querySelector("td"));
  const kinds=new Set(categories.map(c=>c.category));
  const candidate=kinds.has("transactionReference")&&kinds.has("amount")&&kinds.has("timestamp");
  return {status:candidate?"possible_transaction_table":"structure_only",categories,visibleRows:body.length,referenceColumnCount:categories.filter(c=>c.category==="transactionReference").length,policyColumnCount:categories.filter(c=>c.category==="policyReference").length};
 });
 return {status:descriptions.some(t=>t.status==="possible_transaction_table")?"possible_transaction_structure":"no_recognized_transaction_structure",headings:headingsObserved,tableCount:tables.length,tables:descriptions};
}
export async function inspectDebitHistory(page){
 const base={mode:"read_only_debit_structure",purchasePerformed:false,creditRequestPerformed:false,debitVerified:false,referenceVerified:false};
 if(!isDebitInspectionRoute(page.url()))return {...base,status:"unsupported_route"};
 const initial=page.url();
 const result=await page.evaluate(describeDebitHistory);
 if(page.url()!==initial)return {...base,status:"page_changed"};
 return {...base,...result};
}
