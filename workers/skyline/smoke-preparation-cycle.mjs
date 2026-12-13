import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {rehearsePreparation} from "./synthetic-preparation-cycle.mjs";
import {consumeOnce} from "./hosted-login-permit.mjs";
let launches=0;
const launch=async()=>{launches++;return chromium.launch({headless:true});};
const makePermit=()=>{const state=new Map();return ()=>consumeOnce({transaction:fn=>fn({get:async k=>state.get(k),put:async(k,v)=>state.set(k,v)})});};
const firstPermit=makePermit();
const base={mode:"synthetic-only",binding:{},launch,consumePermit:firstPermit};
const disabled=await rehearsePreparation({...base,mode:"off",scenario:"new-one-year"});
assert.equal(disabled.status,"blocked");assert.equal(launches,0);
const one=await rehearsePreparation({...base,scenario:"new-one-year"});
assert.equal(one.status,"passed",JSON.stringify(one));assert.equal(one.durationYears,1);assert.equal(one.lookupMode,"new");
const duplicate=await rehearsePreparation({...base,scenario:"new-one-year"});
assert.equal(duplicate.status,"blocked");assert.equal(launches,1);
const two=await rehearsePreparation({...base,scenario:"existing-two-year",consumePermit:makePermit()});
assert.equal(two.status,"passed",JSON.stringify(two));assert.equal(two.durationYears,2);assert.equal(two.lookupMode,"existing");assert.equal(launches,2);
for(const r of [one,two]){assert.equal(r.loginVerified,true);assert.equal(r.browserClosed,true);assert.equal(r.fixtureQuoteVerified,true);assert.equal(r.sameTabFormVerified,false);assert.equal(r.financialInputsVerified,false);for(const k of ["providerContacted","purchasePerformed","creditRequestPerformed","claimPerformed","uploaded","notificationSent","automaticRetryAllowed","canPurchase","canUpload"])assert.equal(r[k],false);assert(!JSON.stringify(r).includes("FIXTURE123"));}
console.log("Two isolated Chromium login + memory preparation cycles passed; duplicate blocked; no provider contact.");
