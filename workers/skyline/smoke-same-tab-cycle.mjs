import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {rehearseSameTab} from "./synthetic-same-tab-cycle.mjs";
import {consumeOnce} from "./hosted-login-permit.mjs";
let launches=0;
const launch=async()=>{launches++;return chromium.launch({headless:true});};
const permit=()=>{const state=new Map();return ()=>consumeOnce({transaction:fn=>fn({get:async k=>state.get(k),put:async(k,v)=>state.set(k,v)})});};
const base={mode:"synthetic-only",binding:{},launch,scenario:"new-one-year",consumePermit:permit()};
assert.equal((await rehearseSameTab({...base,mode:"off"})).status,"blocked");
assert.equal(launches,0);
for(const scenario of ["new-one-year","existing-two-year"]){
 const args={...base,scenario,consumePermit:permit()};
 const r=await rehearseSameTab(args);
 assert.equal(r.status,"passed",JSON.stringify(r));
 assert.equal(r.loginPosts,1);assert.equal(r.quotePosts,1);
 for(const k of ["loginVerified","sameTabFormVerified","fixtureQuoteVerified","existingIdentityPreserved","browserClosed"])assert.equal(r[k],true);
 for(const k of ["providerContacted","purchasePerformed","creditRequestPerformed","uploaded","notificationSent","automaticRetryAllowed","canPurchase","canUpload","financialInputsVerified"])assert.equal(r[k],false);
 assert(!JSON.stringify(r).includes("FIXTURE123"));
 const before=launches;assert.equal((await rehearseSameTab(args)).reason,"permit_unavailable");assert.equal(launches,before);
}
for(const fault of ["session_expired","identity_mismatch"]){
 const r=await rehearseSameTab({...base,scenario:"existing-two-year",fault,consumePermit:permit()});
 assert.equal(r.status,"blocked",JSON.stringify(r));assert.equal(r.quotePosts,0);assert.equal(r.browserClosed,true);assert.equal(r.purchasePerformed,false);
}
console.log("Same-tab fixture login, preparation, quote and safe failures verified.");
