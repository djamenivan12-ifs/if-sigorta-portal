import test from "node:test";
import assert from "node:assert/strict";
import {recheckPreparedDossier} from "./supervised-prepare.mjs";
import {recheckIssuanceCandidate} from "./pre-issuance-recheck.mjs";
import {chromium} from "playwright-core";
import {describeOfferTable} from "./supervised-quote.mjs";
const page={url:()=>"https://skylinegroupsigorta.com/app/ysSatinAlma"};
const client={passport:"TEST123",hasKimlik:false,startDate:"2027-01-01",durationYears:1,birthDate:"2000-01-01",firstName:"TEST",lastName:"PERSON",gender:"Erkek",nationality:"Kamerun",province:"Karabük",district:"Merkez",address:"TEST ADDRESS"};
const profile={...client,endDate:"2028-01-01"};
test("check original document and all form fields; changed values fail without disclosure",async()=>{
 let r=await recheckPreparedDossier(page,client,{reader:async(_,k)=>profile[k]});assert.equal(r.status,"dossier_rechecked");
 r=await recheckPreparedDossier(page,client,{reader:async(_,k)=>k==="passport"?"OTHER123":k==="endDate"?"2028-02-01":profile[k]});
 assert.equal(r.status,"blocked");assert.deepEqual(r.failedChecks,["identityDocument","endDate"]);assert(!JSON.stringify(r).includes("OTHER123"));
});
const headers=["Şirket","Poliçe Fiyatı","İndirim","Tahsilat","Satın Al"];
const quote={quotePerformed:true,purchasePerformed:false,visibleTableCount:1,lowestObservedCents:34500,tables:[{rowCount:1,rows:[{row:1,valid:true,cents:34500}]}],offerStructure:[{headers,truncated:false,rows:[{row:1,columns:[{column:5,controls:[{tag:"button",title:"Kredi ile anında kes",action:"Kredi ile anında kes",paymentMode:"agency_credit",disabled:false}]}]}]}],rankedOffers:[{row:1,cents:34500,company:"GULF",product:"ECO",recognizedPurchaseControls:1}]};
const now=Date.parse("2026-12-12T19:00:00Z");
const args={client,preparation:{startDateVerified:true,endDateVerified:true},quote,limits:{mode:"simulation",approvedProducts:[{company:"GULF",product:"ECO"}],maxCents:34500,balanceCents:0},credit:{status:"observed",source:"Mevcut krediniz",creditRequestPerformed:false,purchasePerformed:false,balanceCents:208172,observedAt:new Date(now).toISOString()}};
const deps={inspect:async()=>quote,recheck:async()=>({status:"dossier_rechecked"}),now:()=>now};
test("fresh unchanged candidate never grants a purchase permit",async()=>{const r=await recheckIssuanceCandidate(page,args,deps);assert.equal(r.status,"candidate_rechecked_not_authorized");assert.equal(r.purchaseAuthorized,false);assert.equal(r.candidate.cents,34500)});
test("changed quote, changed dossier and stale credit blocked",async()=>{
 assert.equal((await recheckIssuanceCandidate(page,args,{...deps,inspect:async()=>({...quote,lowestObservedCents:35000})})).reason,"quote_changed");
 assert.equal((await recheckIssuanceCandidate(page,args,{...deps,recheck:async()=>({status:"blocked"})})).reason,"dossier_changed_or_unreadable");
 assert.equal((await recheckIssuanceCandidate(page,args,{...deps,now:()=>now+31000})).reason,"missing_or_stale_dashboard_credit");
});
test("duplicate target native controls cannot be accepted even if summary says one",async()=>{
 const q=structuredClone(quote);q.offerStructure[0].rows[0].columns[0].controls.push(q.offerStructure[0].rows[0].columns[0].controls[0]);
 assert.equal((await recheckIssuanceCandidate(page,{...args,quote:q},{...deps,inspect:async()=>q})).reason,"purchase_control_not_unique");
});
test("browser detects control overflow instead of silently truncating",async()=>{
 const browser=await chromium.launch({headless:true,chromiumSandbox:false});
 try{const p=await browser.newPage();await p.setContent("<table><thead><tr>"+headers.map(x=>"<th>"+x+"</th>").join("")+"</tr></thead><tbody><tr><td>GULF ECO</td><td>500 TL</td><td>0 TL</td><td>345 TL</td><td>"+Array.from({length:9},()=>'<button title="Kredi ile anında kes">X</button>').join("")+"</td></tr></tbody></table>");assert.equal((await p.locator("table").evaluate(describeOfferTable)).truncated,true);}finally{await browser.close()}
});
