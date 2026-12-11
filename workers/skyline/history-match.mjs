import {isHistoryUrl,describeHistoryTable} from "./inspect-history.mjs";
export function validPolicyTarget(target){
 if(!target||typeof target.policyNumber!=="string"||!/^[0-9A-Za-z\/-]{5,100}$/u.test(target.policyNumber)||typeof target.fullName!=="string"||/(?:…|\.{2,})/u.test(target.fullName)||!/\p{L}/u.test(target.fullName)||!/^[\p{L}\p{M} .'’-]{2,200}$/u.test(target.fullName.trim())||typeof target.startDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(target.startDate))return false;
 const d=new Date(target.startDate+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===target.startDate;
}
// The exact full reference is supplied from an independently verified issued
// policy. Do not infer missing numbers from names or visible row positions.
// This browser-side function returns only counts and booleans, never cell values.
export function reviewHistoryRows(table,target){
 const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/g," ").toLocaleUpperCase("tr");
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible";
 const cellsOf=r=>[...r.querySelectorAll(":scope > td,:scope > th")];
 const expected=["Tür","ID","Poliçe No","Poliçe Sahibi","İlgili Kişi","Prim","Tahsilat","Poliçe Başlangıç","Oluşturma Tarihi","Şirket","Durum","Ödeme",""];
 const headers=[...table.querySelectorAll("thead tr")].filter(r=>r.closest("table")===table&&visible(r)&&!r.querySelector("input,select,textarea")&&cellsOf(r).length===expected.length&&cellsOf(r).every((c,i)=>norm(c.innerText)===norm(expected[i])));
 const rows=[...table.querySelectorAll("tbody tr")].filter(r=>r.closest("table")===table&&visible(r)&&r.querySelector("td"));
 if(headers.length!==1||!rows.length||rows.length>60||rows.some(r=>cellsOf(r).length!==13))return {status:"unverified_layout",visibleRowCount:rows.length};
 const values=rows.map(r=>({row:r,cells:cellsOf(r)}));
 const dateOf=cells=>{
  const start=cells[7].innerText.trim();
  const dmy=/^(\d{2})[.-](\d{2})[.-](\d{4})$/u.exec(start);
  return dmy?dmy[3]+"-"+dmy[2]+"-"+dmy[1]:start;
 };
 const matches=values.filter(v=>v.cells[2].innerText.trim()===target.policyNumber);
 if(!matches.length)return {status:"policy_not_visible",visibleRowCount:rows.length,numberMatches:0,periodMatches:0};
 const periods=matches.filter(v=>dateOf(v.cells)===target.startDate);
 // A common policy number may cover several annual records. A period must
 // identify exactly one row before checking the insured and other fields.
 if(periods.length>1)return {status:"ambiguous_policy_period",visibleRowCount:rows.length,numberMatches:matches.length,periodMatches:periods.length};
 if(!periods.length&&matches.length>1)return {status:"policy_period_not_visible",visibleRowCount:rows.length,numberMatches:matches.length,periodMatches:0};
 const {cells}=periods[0]??matches[0];
 const date=dateOf(cells);
 const buttons=[...cells[12].querySelectorAll("button[title]")].filter(e=>visible(e)&&!e.matches(":disabled,[aria-disabled=true],.disabled")&&e.getAttribute("title")==="İndir");
 const checks={policyNumber:true,insuredName:!/(?:…|\.{3})/u.test(cells[4].innerText)&&norm(cells[4].innerText)===norm(target.fullName),startDate:date===target.startDate,type:norm(cells[0].innerText)===norm("Yabancı Sağlık"),status:norm(cells[10].innerText)===norm("Onaylandı"),uniqueDownloadButton:buttons.length===1};
 if(target.selectVerifiedButton===true)return Object.values(checks).every(Boolean)?buttons[0]:null;
 return {status:Object.values(checks).every(Boolean)?"exact_visible_match":"policy_mismatch",visibleRowCount:rows.length,numberMatches:matches.length,periodMatches:periods.length,checks};
}
export async function previewHistoryMatch(page,target){
 const base={mode:"policy_match_preview",downloadPerformed:false,purchasePerformed:false,documentContentVerified:false};
 if(!validPolicyTarget(target))return {...base,status:"invalid_local_target"};
 if(!isHistoryUrl(page.url()))return {...base,status:"unexpected_history_route"};
 const tables=page.locator("table:visible");
 const count=await tables.count();
 if(count!==1)return {...base,status:"ambiguous_history_table"};
 const layout=await tables.first().evaluate(describeHistoryTable);
 if(!layout.rowShapeVerified||layout.truncated)return {...base,status:"unverified_layout"};
 const report=await tables.first().evaluate(reviewHistoryRows,{policyNumber:target.policyNumber,fullName:target.fullName,startDate:target.startDate});
 if(!isHistoryUrl(page.url()))return {...base,status:"history_changed"};
 return {...base,...report};
}
