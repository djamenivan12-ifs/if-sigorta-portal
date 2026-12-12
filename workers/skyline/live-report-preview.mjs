import {preferredIdentity} from "./client-profile.mjs";
// Read-only local observation, not financial authorization. Raw table data
// lives only in local process memory. Never log, persist or upload it.
const CREDIT=["Tarih","İşlem","Tutar","Bakiye","İşlemi yapan","Açıklama"];
const POLICY=["Bayi","Şirket","Ürün","Poliçe No","Prim","Tahsilat","Alacak/Borç","İşlem Tarihi","Sigortalı","Pasaport No","TC Kimlik No","Başlangıç","Ödeme","Bitiş","Durum"];
export const isReportsUrl=raw=>{try{const u=new URL(raw);return u.origin==="https://skylinegroupsigorta.com"&&u.pathname==="/app/raporlar"&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false;}};
export function readVisibleReport({headers}){
 const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleUpperCase("tr");
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible";
 const rowsOf=(table,selector)=>[...table.querySelectorAll(selector)].filter(r=>r.closest("table")===table&&visible(r));
 const cells=r=>[...r.querySelectorAll(":scope > th,:scope > td")];
 const tables=[...document.querySelectorAll("table")].filter(visible);
 const matches=tables.filter(t=>{
  const h=rowsOf(t,"thead tr").filter(r=>!r.querySelector("input,select,textarea"));
  return h.length===1&&cells(h[0]).length===headers.length&&cells(h[0]).every((c,i)=>c.colSpan===1&&c.rowSpan===1&&norm(c.innerText)===norm(headers[i]));
 });
 if(matches.length!==1)return {status:"report_header_missing_or_ambiguous"};
 const rows=rowsOf(matches[0],"tbody tr");
 if(!rows.length||rows.length>2000||rows.some(r=>cells(r).length!==headers.length||cells(r).some(c=>c.colSpan!==1||c.rowSpan!==1||c.innerText.length>500)))return {status:"unsupported_report_rows"};
 return {status:"observed",rows:rows.map(r=>cells(r).map(c=>c.innerText.trim()))};
}
const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleUpperCase("tr");
const money=v=>{const m=/^([+-]?)((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2})$/u.exec(v);if(!m)return null;const n=(Number(m[2].replaceAll(".",""))*100+Number(m[3]))*(m[1]==="-"?-1:1);return Number.isSafeInteger(n)?n:null;};
const date=v=>{const m=/^(\d{2})\.(\d{2})\.(\d{4})$/u.exec(v);if(!m)return null;const iso=m[3]+"-"+m[2]+"-"+m[1];const t=Date.parse(iso+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===iso?iso:null;};
function time(v,seconds){
 const m=(seconds?/^(\d{2}\.\d{2}\.\d{4}) ((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)$/u:/^(\d{2}\.\d{2}\.\d{4}) ((?:[01]\d|2[0-3]):[0-5]\d)$/u).exec(v);
 const d=m&&date(m[1]);return d?d+"T"+m[2]:null;
}
const base={mode:"local_live_report_observation",purchasePerformed:false,creditRequestPerformed:false,uploadedToIfSigorta:false,debitVerified:false,independentReferenceVerified:false,automaticFinalizationAllowed:false,automaticRetryAllowed:false,reportCompletenessVerified:false};
const blocked=reason=>({...base,status:"blocked",reason});
export function compareVisibleReports(credit,policy,{client,target,limits}={}){
 if(credit?.status!=="observed"||policy?.status!=="observed")return blocked("report_layout_or_rows");
 if(!client||!target||!limits||!Number.isSafeInteger(limits.maxCents)||limits.maxCents<=0)return blocked("local_target_invalid");
 if(!Array.isArray(credit.rows)||!Array.isArray(policy.rows)||credit.rows.length<2||policy.rows.length<1||credit.rows.length>2000||policy.rows.length>2000||
 credit.rows.some(r=>!Array.isArray(r)||r.length!==6||r.some(v=>typeof v!=="string"))||policy.rows.some(r=>!Array.isArray(r)||r.length!==15||r.some(v=>typeof v!=="string")))return blocked("invalid_rows");
 const debits=credit.rows.map(r=>({minute:time(r[0],false),kind:r[1],amount:money(r[2]),balance:money(r[3]),account:r[4],description:r[5]}));
 const policies=policy.rows.map(r=>({account:r[0],company:r[1],product:r[2],number:r[3],collected:money(r[5]),receivable:money(r[6]),timestamp:time(r[7],true),name:r[8],passport:r[9],kimlik:r[10],start:date(r[11]),payment:r[12],end:date(r[13]),status:r[14]}));
 if(debits.some(r=>!r.minute||r.amount===null||r.balance===null)||policies.some(r=>!r.timestamp))return blocked("unsupported_date_or_amount");
 // Do not infer ordering by row position unless the statement is chronological.
 if(debits.some((r,i)=>i>0&&r.minute<debits[i-1].minute))return blocked("credit_order");
 const matching=policies.filter(p=>p.number===target.policyNumber&&p.start===target.startDate);
 if(matching.length!==1)return blocked("policy_missing_or_ambiguous");
 const p=matching[0],minute=p.timestamp.slice(0,16);
 const nameMatches=norm(p.name)===norm(target.fullName);
 // The form actually submits preferredIdentity (passport first), even
 // for a Kimlik holder. Compare that exact document in its proper column.
 let chosen;try{chosen=preferredIdentity(client);}catch{return blocked("local_identity_missing");}
 const canonicalId=v=>typeof v==="string"&&/^[A-Za-z0-9]+$/u.test(v.trim())?v.trim().toUpperCase():null;
 const matchesId=(a,b)=>canonicalId(a)!==null&&canonicalId(a)===canonicalId(b);
 const state=v=>!v||v==="-"?"empty":/[*•…]/u.test(v)?"masked":canonicalId(v)!==null?"alphanumeric":"other_format";
 const secondary=chosen.field==="passport"?"kimlik":"passport";
 const secondaryProvided=canonicalId(client[secondary])!==null;
 const secondaryAbsent=state(p[secondary])==="empty";
 const secondaryConsistent=!secondaryProvided||secondaryAbsent||matchesId(p[secondary],client[secondary]);
 const documentMatches=matchesId(p[chosen.field],chosen.value)&&secondaryConsistent;
 const identityDiagnostics={submittedField:chosen.field,passportColumnState:state(p.passport),kimlikColumnState:state(p.kimlik),passportExactMatch:matchesId(p.passport,client.passport),kimlikExactMatch:matchesId(p.kimlik,client.kimlik),secondaryConsistent};
 const allowed=Array.isArray(limits.approvedProducts)&&limits.approvedProducts.some(x=>{
  // Explicit mapping only for observed GULF ECO label. Other companies
  // need their own verified label mapping, no substring matching.
  return x.company==="GULF"&&x.product==="ECO"&&norm(p.company)===norm("GULF SİGORTA ECO");
 });
 // Fixed boolean diagnostics only; never expose a client's identifiers,
 // provider labels, amounts on mismatches, or the contents of a report row.
 const checks={
  insuredName:nameMatches,
  identityDocument:documentMatches,
  endDate:p.end===target.endDate,
  approvedCompanyProduct:allowed,
  productType:p.product==="Yabancı Sağlık",
  creditPayment:p.payment==="Kredi",
  activeStatus:p.status==="Aktif",
  collectionAmountValid:Number.isSafeInteger(p.collected)&&p.collected>0,
  withinLocalCap:Number.isSafeInteger(p.collected)&&p.collected>0&&p.collected<=limits.maxCents,
  receivableAmountValid:Number.isSafeInteger(p.receivable),
  receivableMatchesCollection:Number.isSafeInteger(p.receivable)&&Number.isSafeInteger(p.collected)&&p.receivable===p.collected
 };
 if(!Object.values(checks).every(Boolean))return {...blocked("policy_fields_mismatch"),checks,failedChecks:Object.keys(checks).filter(k=>!checks[k]),...(!documentMatches?{identityDiagnostics}:{})};
 const sameMinute=debits.map((r,i)=>({r,i})).filter(x=>x.r.minute===minute);
 if(sameMinute.length!==1||policies.filter(r=>r.timestamp.slice(0,16)===minute).length!==1)return blocked("same_minute_ambiguity");
 const {r:d,i}=sameMinute[0];
 if(i===0)return blocked("prior_balance_not_visible");
 if(d.account!==p.account||d.kind!=="Düşüm"||d.description!=="Poliçe satın alma talebi - tahsilat"||d.amount!==-p.collected||d.balance<0||debits[i-1].balance+d.amount!==d.balance)return blocked("debit_or_balance_mismatch");
 // Validate the visible chain too, not only the matched two rows.
 if(debits.some((r,j)=>j>0&&debits[j-1].balance+r.amount!==r.balance))return blocked("visible_balance_chain_mismatch");
 return {...base,status:"visible_correlation_pending_independent_review",matchedPolicyRows:1,matchedDebitRows:1,amountCents:p.collected,balanceBeforeCents:debits[i-1].balance,balanceAfterCents:d.balance,identityMatches:true,coverageMatches:true,independentReferenceAvailable:false};
}
export async function captureReport(page,kind){
 if(!["credit","policy"].includes(kind)||!isReportsUrl(page.url()))return {status:"unexpected_report_route"};
 const result=await page.evaluate(readVisibleReport,{headers:kind==="credit"?CREDIT:POLICY});
 if(!isReportsUrl(page.url()))return {status:"report_route_changed"};
 return result;
}
