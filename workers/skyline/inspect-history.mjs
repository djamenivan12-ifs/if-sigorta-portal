// History inspection only. Never export policy numbers, customer names, dates,
// amounts, URLs, raw attributes, or click any controls.
export function isHistoryUrl(raw){
 try{const u=new URL(raw);return u.origin==="https://skylinegroupsigorta.com"&&u.pathname.replace(/\/+$/,"").toLowerCase()==="/app/policeislemleri";}catch{return false;}
}
export function describeHistoryTable(table){
 const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/g," ").toLocaleUpperCase("tr");
 const actions=["İndir","Poliçe İndir","Poliçeyi İndir","PDF İndir","PDF","Poliçe PDF","Yazdır","Poliçe Yazdır","Görüntüle","Poliçe Görüntüle","Detay","Detaylar","İptal","Yenile","Düzenle"];
 const known=(v,list)=>list.find(x=>norm(x)===norm(v))??null;
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible";
 // Skyline has a filter row before the actual labels. Match the full observed
 // sequence, not the first row, and never infer a column from position alone.
 const expected=["Tür","ID","Poliçe No","Poliçe Sahibi","İlgili Kişi","Prim","Tahsilat","Poliçe Başlangıç","Oluşturma Tarihi","Şirket","Durum","Ödeme",""];
 const candidates=[...table.querySelectorAll("thead tr")].filter(r=>r.closest("table")===table&&visible(r));
 const cellsOf=r=>[...r.querySelectorAll(":scope > th,:scope > td")];
 const exact=candidates.filter(r=>{
  const cells=cellsOf(r);
  return cells.length===expected.length&&!r.querySelector("input,select,textarea")&&cells.every((c,i)=>norm(c.innerText)===norm(expected[i]));
 });
 const header=exact.length===1?exact[0]:null;
 const headers=header?expected.map(x=>x||"actions"):[];
 const rows=[...table.querySelectorAll("tbody tr")].filter(r=>r.closest("table")===table&&visible(r)&&r.querySelector("td"));
 // Aggregate completeness indicators only. No actual identifiers or names leave
 // the page. An untruncated DOM string is a candidate, not proof of exact identity.
 const shapeCounts=(index,kind)=>{
  const out={sampled:0,missing:0,ellipsisText:0,nonEllipsisText:0,matchingTitle:0,titleCandidate:0,overflowClipped:0};
  for(const row of rows.slice(0,60)){
   out.sampled++;
   const cell=cellsOf(row)[index];
   const val=String(cell?.innerText??"").trim();
   if(!val){out.missing++;continue;}
   const ellipsis=/…|\.{3}/u.test(val);
   out[ellipsis?"ellipsisText":"nonEllipsisText"]++;
   const nodes=[cell,...cell.querySelectorAll("[title]")].filter(Boolean);
   const titleValues=[...new Set(nodes.map(e=>String(e.getAttribute("title")??"").trim()).filter(Boolean))];
   const validTitle=titleValues.length===1&&!/…|\.{3}/u.test(titleValues[0])&&(kind==="number"?/^[0-9A-Za-z\/-]{5,100}$/u.test(titleValues[0]):/^[\p{L}\p{M} .'’-]{2,200}$/u.test(titleValues[0]));
   if(validTitle&&norm(titleValues[0])===norm(val))out.matchingTitle++;
   if(validTitle&&ellipsis&&norm(titleValues[0]).startsWith(norm(val.replace(/(?:…|\.{3})\s*$/u,""))))out.titleCandidate++;
   if([cell,...cell.querySelectorAll("*")].some(e=>visible(e)&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).textOverflow==="ellipsis"))out.overflowClipped++;
  }
  return out;
 };
 const layout=header?"observed_13_column_layout":exact.length>1?"ambiguous_header":"unrecognized_header";
 const rowShapeVerified=!!header&&rows.length>0&&rows.every(r=>cellsOf(r).length===expected.length);
 const valueShapes=rowShapeVerified?{policyNumber:shapeCounts(2,"number"),insuredName:shapeCounts(4,"name")}:null;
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
 return {layout,headerRowCount:candidates.length,headers,visibleRowCount:rows.length,rowShapeVerified,truncated:rows.length>60||headers.length>40,valueShapes,columns};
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
