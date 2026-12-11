// History inspection only. Never export policy numbers, customer names, dates,
// amounts, URLs, raw attributes, or click any controls.
export function isHistoryUrl(raw){
 try{const u=new URL(raw);return u.origin==="https://skylinegroupsigorta.com"&&u.pathname.replace(/\/+$/,"").toLowerCase()==="/app/policeislemleri";}catch{return false;}
}
export function describeHistoryTable(table){
 const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/g," ").toLocaleUpperCase("tr");
 const labels=["Poliçe No","Poliçe Numarası","Poliçe","Sigortalı","Sigortalı Adı Soyadı","Adı Soyadı","Ad Soyad","Passport No","Pasaport No","Kimlik No","Şirket","Sigorta Şirketi","Ürün","Ürün Adı","Başlangıç Tarihi","Bitiş Tarihi","Başlangıç","Bitiş","Poliçe Başlangıç Tarihi","Poliçe Bitiş Tarihi","Tanzim Tarihi","Düzenleme Tarihi","Tarih","Durum","Poliçe Durumu","Prim","Tahsilat","İşlem","İşlemler","İndir","PDF","Yazdır","Belge","Acente","Kullanıcı","Yenileme","İptal"];
 const actions=["İndir","Poliçe İndir","Poliçeyi İndir","PDF İndir","PDF","Poliçe PDF","Yazdır","Poliçe Yazdır","Görüntüle","Poliçe Görüntüle","Detay","Detaylar","İptal","Yenile","Düzenle"];
 const known=(v,list)=>list.find(x=>norm(x)===norm(v))??null;
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible";
 const header=table.querySelector("thead tr")??table.querySelector("tr:has(th)");
 const headers=header?[...header.querySelectorAll(":scope > th,:scope > td")].map(c=>known(c.innerText,labels)??"other"):[];
 const rows=[...table.querySelectorAll("tbody tr")].filter(r=>visible(r)&&r.querySelector("td"));
 // Summarize control shapes per column, not per customer. Never read row text.
 const columns=[];
 for(let i=0;i<Math.min(headers.length,40);i++){
  const counts=new Map();
  for(const row of rows.slice(0,60)){
   const c=row.querySelectorAll(":scope > td")[i];
   if(!c)continue;
   for(const e of [...c.querySelectorAll("button,a,[role=button]")].filter(visible).slice(0,12)){
    const title=known(e.getAttribute("title"),actions);
    const aria=known(e.getAttribute("aria-label"),actions);
    const label=known(e.textContent,actions);
    const icons=[...new Set([e,...e.querySelectorAll("i,span,svg")].flatMap(x=>[...x.classList].filter(k=>["fa-download","fa-file-pdf","fa-print","fa-eye","fa-times","bi-download","bi-file-pdf","bi-printer","bi-eye","glyphicon-download-alt"].includes(k))))].sort();
    const shape={tag:e.localName==="a"?"a":e.localName==="button"?"button":"role_button",title,aria,label,hasTitle:e.hasAttribute("title"),hasAriaLabel:e.hasAttribute("aria-label"),hasDownload:e.hasAttribute("download"),hasSvg:!!e.querySelector("svg"),disabled:e.matches(":disabled,[aria-disabled=true],.disabled"),icons};
    const key=JSON.stringify(shape);
    counts.set(key,(counts.get(key)??0)+1);
   }
  }
  if(counts.size)columns.push({column:i+1,controls:[...counts].map(([key,count])=>({...JSON.parse(key),count}))});
 }
 return {headers,visibleRowCount:rows.length,truncated:rows.length>60||headers.length>40,columns};
}
export async function inspectPolicyHistory(page){
 if(!isHistoryUrl(page.url()))throw Error("Unexpected history route");
 const tables=page.locator("table:visible");
 const count=await tables.count();
 if(count>12)throw Error("Too many history tables");
 const structure=[];
 for(let i=0;i<count;i++)structure.push(await tables.nth(i).evaluate(describeHistoryTable));
 if(!isHistoryUrl(page.url()))throw Error("History navigation changed");
 return {mode:"history_structure_only",visibleTableCount:count,tables:structure,downloadPerformed:false,purchasePerformed:false};
}
