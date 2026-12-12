import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {compareVisibleReports,readVisibleReport,isReportsUrl,captureReport} from "./live-report-preview.mjs";
const context={client:{passport:"TEST123",hasKimlik:false},target:{policyNumber:"TEST-POLICY",fullName:"SYNTHETIC PERSON",startDate:"2027-01-13",endDate:"2028-01-13"},limits:{maxCents:34500,approvedProducts:[{company:"GULF",product:"ECO"}]}};
const c=()=>({status:"observed",rows:[["12.12.2026 22:17","Düşüm","-345,00","1.736,72","TEST-ACCOUNT","Poliçe satın alma talebi - tahsilat"],["12.12.2026 22:20","Düşüm","-345,00","1.391,72","TEST-ACCOUNT","Poliçe satın alma talebi - tahsilat"]]});
const p=()=>({status:"observed",rows:[["TEST-ACCOUNT","GULF SİGORTA ECO","Yabancı Sağlık","TEST-POLICY","575,00","345,00","345,00","12.12.2026 22:20:34","SYNTHETIC PERSON","TEST123","-","13.01.2027","Kredi","13.01.2028","Aktif"]]});
test("observed correlation only; no independent reference or finalization",()=>{const r=compareVisibleReports(c(),p(),context);assert.equal(r.status,"visible_correlation_pending_independent_review");assert.equal(r.balanceBeforeCents,173672);assert.equal(r.balanceAfterCents,139172);assert.equal(r.debitVerified,false);assert.equal(r.reportCompletenessVerified,false);assert.equal(r.automaticFinalizationAllowed,false);assert(!/TEST-ACCOUNT|TEST123|SYNTHETIC PERSON|TEST-POLICY/.test(JSON.stringify(r)))});
test("wrong identity, cost, dates, company, payment or status blocked",()=>{for(const [i,v] of [[9,"OTHER"],[5,"346,00"],[13,"14.01.2028"],[1,"OTHER ECO"],[12,"Kart"],[14,"İptal"]]){const x=p();x.rows[0][i]=v;assert.equal(compareVisibleReports(c(),x,context).status,"blocked")}});
test("same minute ambiguity, missing prior balance, invalid balance and layout blocked",()=>{let x=c();x.rows.push([...x.rows[1]]);assert.equal(compareVisibleReports(x,p(),context).reason,"same_minute_ambiguity");x=c();x.rows.shift();assert.equal(compareVisibleReports(x,p(),context).status,"blocked");x=c();x.rows[1][3]="1.391,71";assert.equal(compareVisibleReports(x,p(),context).status,"blocked");assert.equal(compareVisibleReports({status:"wrong"},p(),context).status,"blocked")});
test("route restricted and no evaluation outside report",async()=>{assert(isReportsUrl("https://skylinegroupsigorta.com/app/raporlar"));assert(!isReportsUrl("https://skylinegroupsigorta.com/app/raporlar?x=1"));assert.equal((await captureReport({url:()=>"https://other.example/"},"credit")).status,"unexpected_report_route")});
test("browser exact visible table, never positional fallback",async()=>{const browser=await chromium.launch({headless:true,chromiumSandbox:false});try{const page=await browser.newPage();const header=["Tarih","İşlem","Tutar","Bakiye","İşlemi yapan","Açıklama"];const html="<table><thead><tr>"+header.map(x=>"<th>"+x+"</th>").join("")+"</tr></thead><tbody><tr>"+c().rows[0].map(x=>"<td>"+x+"</td>").join("")+"</tr></tbody></table>";await page.setContent(html);assert.equal((await page.evaluate(readVisibleReport,{headers:header})).status,"observed");await page.setContent(html+html);assert.equal((await page.evaluate(readVisibleReport,{headers:header})).status,"report_header_missing_or_ambiguous")}finally{await browser.close()}});

test("real report mismatch identifies only fixed field categories, never values",()=>{
 const x=p();
 x.rows[0][8]="PRIVATE PERSON";
 x.rows[0][9]="PRIVATE123";
 x.rows[0][1]="PRIVATE INSURER";
 x.rows[0][6]="-345,00";
 const r=compareVisibleReports(c(),x,context);
 assert.equal(r.reason,"policy_fields_mismatch");
 assert.deepEqual(r.failedChecks,["insuredName","identityDocument","approvedCompanyProduct","receivableMatchesCollection"]);
 assert.equal(r.checks.endDate,true);
 assert.equal(r.checks.withinLocalCap,true);
 assert.equal(r.debitVerified,false);
 assert.equal(r.automaticFinalizationAllowed,false);
 assert(!/PRIVATE|TEST123|TEST-POLICY|345/.test(JSON.stringify(r)));
});
test("invalid money is distinguishable from unequal money without leaking amounts",()=>{
 const x=p();x.rows[0][6]="invalid";x.rows[0][5]="346,00";
 const r=compareVisibleReports(c(),x,context);
 assert.deepEqual(r.failedChecks,["withinLocalCap","receivableAmountValid","receivableMatchesCollection"]);
 assert.equal(r.checks.collectionAmountValid,true);
 assert.equal(r.automaticRetryAllowed,false);
});

test("Kimlik holder is still submitted by passport; require that exact passport and reject conflicting known secondary ID",()=>{
 const ctx={...context,client:{...context.client,hasKimlik:true,kimlik:"11111111111"}};
 assert.equal(compareVisibleReports(c(),p(),ctx).status,"visible_correlation_pending_independent_review");
 let x=p();x.rows[0][9]="OTHER";x.rows[0][10]="11111111111";
 let r=compareVisibleReports(c(),x,ctx);
 assert.equal(r.checks.identityDocument,false);assert.equal(r.identityDiagnostics.submittedField,"passport");assert.equal(r.identityDiagnostics.kimlikExactMatch,true);
 x=p();x.rows[0][10]="22222222222";r=compareVisibleReports(c(),x,ctx);assert.equal(r.checks.identityDocument,false);assert.equal(r.identityDiagnostics.secondaryConsistent,false);
 x=p();x.rows[0][9]="***";r=compareVisibleReports(c(),x,ctx);assert.equal(r.identityDiagnostics.passportColumnState,"masked");assert.equal(r.checks.identityDocument,false);
 assert(!/11111111111|22222222222|TEST123/.test(JSON.stringify(r)));
});
test("passport ASCII case normalization, no masked, punctuation or blank matches",()=>{
 const ctx={...context,client:{...context.client,passport:"ai123"}};
 let x=p();x.rows[0][9]="AI123";assert.equal(compareVisibleReports(c(),x,ctx).status,"visible_correlation_pending_independent_review");
 for(const value of ["AI-123","A***3","-",""]) {x=p();x.rows[0][9]=value;assert.equal(compareVisibleReports(c(),x,ctx).checks.identityDocument,false);}
});
