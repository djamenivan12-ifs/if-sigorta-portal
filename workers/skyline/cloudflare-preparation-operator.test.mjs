import test from "node:test";
import assert from "node:assert/strict";
import {preparationOperator} from "./cloudflare-preparation-operator.mjs";
const token="a".repeat(64);
const request=(path,headers={Authorization:"Bearer "+token},method="POST")=>new Request("http://127.0.0.1:8790"+path,{method,headers});
const success={status:"passed",syntheticOnly:true,providerContacted:false,purchasePerformed:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false,loginVerified:true,sameTabFormVerified:true,fixtureQuoteVerified:true,existingIdentityPreserved:true,browserClosed:true,financialInputsVerified:false,loginPosts:1,quotePosts:1,blockedRequests:0};
test("closed default, invalid scenario, browser request and body cannot call RPC",async()=>{let calls=0;const e={PREPARATION_PREVIEW:{run:async()=>{calls++;return success;}}};const on={...e,IF_AUTO_PREPARATION_LOCAL_MODE:"synthetic-only"};assert.equal((await preparationOperator(request("/new-one-year"),e)).status,403);assert.equal((await preparationOperator(request("/purchase"),on)).status,404);assert.equal((await preparationOperator(request("/new-one-year",{Origin:"https://example.invalid",Authorization:"Bearer "+token}),on)).status,403);assert.equal((await preparationOperator(new Request("http://localhost/new-one-year",{method:"POST",body:"x",headers:{Authorization:"Bearer "+token}}),on)).status,400);assert.equal(calls,0);});
test("only one attempt per scenario, no unsafe output or retry",async()=>{let calls=0;const e={IF_AUTO_PREPARATION_LOCAL_MODE:"synthetic-only",PREPARATION_PREVIEW:{run:async(t,s)=>{calls++;assert.equal(t,token);if(s==="existing-two-year")return {...success,canPurchase:true};return {...success,secret:"private"};}}};const r=await preparationOperator(request("/new-one-year"),e);assert.equal(r.status,200);assert.equal((await r.json()).secret,undefined);assert.equal((await preparationOperator(request("/new-one-year"),e)).status,409);assert.equal((await preparationOperator(request("/existing-two-year"),e)).status,503);assert.equal((await preparationOperator(request("/existing-two-year"),e)).status,409);assert.equal(calls,2);});

import {reviewAcquisition,classifyLaunchFailure} from "./browser-acquisition-preview.mjs";
test("availability preflight distinguishes limits without leaking session IDs",()=>{
 const v={activeSessions:[{id:"PRIVATE"}],allowedBrowserAcquisitions:1,maxConcurrentSessions:3,timeUntilNextAllowedBrowserAcquisition:0};
 assert.equal(reviewAcquisition(v).status,"available");
 assert.equal(reviewAcquisition({...v,allowedBrowserAcquisitions:0}).reason,"acquisition_rate_limit");
 assert.equal(reviewAcquisition({...v,timeUntilNextAllowedBrowserAcquisition:1000}).reason,"acquisition_rate_limit");
 assert.equal(reviewAcquisition({...v,maxConcurrentSessions:1}).reason,"concurrency_limit");
 assert.equal(reviewAcquisition(null).reason,"limits_unverified");
 assert(!JSON.stringify(reviewAcquisition(v)).includes("PRIVATE"));
 assert.equal(classifyLaunchFailure(Error("429 Browser time limit exceeded for today PRIVATE")),"daily_browser_limit");
 assert.equal(classifyLaunchFailure(Error("429 PRIVATE")),"browser_rate_or_quota_limit");
 assert.equal(classifyLaunchFailure(Error("PRIVATE")),"browser_launch_unverified");
});

import {inspectConsumedPermit} from "./hosted-login-permit.mjs";
test("diagnostic never writes or resets a permit",async()=>{
 for(const [value,expected] of [[undefined,"unused"],[true,"consumed"],[false,"unknown"]])assert.equal(await inspectConsumedPermit({get:async()=>value,put:async()=>{throw Error("write");}}),expected);
 assert.equal(await inspectConsumedPermit({get:async()=>{throw Error("private");}}),"unknown");
});
test("closed local diagnostic permits only sanitized read-only response",async()=>{
 let reads=0;
 const observed={mode:"closed_preparation_diagnostic",status:"observed",syntheticOnly:true,browserInvoked:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false,dailyBudgetVerified:false,oneYearPermit:"consumed",twoYearPermit:"consumed",acquisition:"acquisition_available",secret:"PRIVATE"};
 const e={IF_AUTO_PREPARATION_LOCAL_MODE:"off",PREPARATION_PREVIEW:{diagnostic:async()=>{reads++;return observed;},run:async()=>{throw Error("must not run");}}};
 const req=new Request("http://127.0.0.1:8790/diagnostic");
 assert.equal((await preparationOperator(req,{...e,IF_AUTO_PREPARATION_LOCAL_MODE:"synthetic-only"})).status,403);
 const r=await preparationOperator(req,e);assert.equal(r.status,200);assert.equal((await r.json()).secret,undefined);assert.equal(reads,1);
 observed.canPurchase=true;assert.equal((await preparationOperator(req,e)).status,409);
});
