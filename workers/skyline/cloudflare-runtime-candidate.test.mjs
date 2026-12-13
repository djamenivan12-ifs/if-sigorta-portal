import test from "node:test";import assert from "node:assert/strict";import {candidateFetch,candidateScheduled} from "./cloudflare-runtime-candidate.mjs";
const env={IF_AUTO_RUNTIME_MODE:"synthetic-only",IF_AUTO_SYNTHETIC_JOB_MODE:"synthetic-only"};
const now=Date.parse("2026-12-12T01:00:00Z"),measurement={observedAt:now,usageVerified:true,usedMs:1000,limitMs:600000,expectedNextMs:45000,reserveMs:10000};
const passed={status:"passed",syntheticOnly:true,providerContacted:false,purchasePerformed:false,productionTouched:false,automaticRetry:false,browserAttempted:true,browserMs:1239};
const acquisition={activeSessions:[],allowedBrowserAcquisitions:1,maxConcurrentSessions:3,timeUntilNextAllowedBrowserAcquisition:0};
function memoryStorage(){const data=new Map();let tail=Promise.resolve();return {transaction(fn){const next=tail.then(()=>fn({get:async k=>data.get(k),put:async(k,v)=>data.set(k,v)}));tail=next.catch(()=>{});return next;}};}
function fixture(extra={}){let calls=0,retries=0;const logs=[];return{logs,calls:()=>calls,retries:()=>retries,controller:{cron:"*/15 * * * *",scheduledTime:now,noRetry(){retries++}},options:{clock:()=>now,makeId:()=>"test-invocation",emit:r=>logs.push(r),readBudget:async()=>measurement,readAcquisition:async()=>acquisition,storage:memoryStorage(),run:async()=>{calls++;return passed},...extra}}}
test("default deployment held; stale usage and exhausted quota never run",async()=>{for(const readBudget of [undefined,async()=>({...measurement,observedAt:now-30001}),async()=>({...measurement,usedMs:590000}),async()=>({...measurement,usageVerified:false})]){const f=fixture({readBudget});const r=await candidateScheduled(f.controller,env,f.options);assert.equal(r.status,"held");assert.equal(f.calls(),0);assert.equal(f.retries(),1)}});
test("one synthetic cycle yields a bounded receipt and no purchase",async()=>{const f=fixture();assert.equal((await candidateScheduled(f.controller,env,f.options)).status,"passed");assert.equal(f.calls(),1);assert.equal(f.logs[0].event,"if_auto_synthetic_receipt");assert.equal(f.logs[0].receipt.browserMs,1239);assert.equal(f.retries(),1)});
test("uncertain outcome or unsafe receipt stops without retry",async()=>{for(const run of [async()=>{throw Error("private raw error")},async()=>({...passed,purchasePerformed:true})]){const f=fixture({run});assert.equal((await candidateScheduled(f.controller,env,f.options)).status,"held");assert(!JSON.stringify(f.logs).includes("private raw error"));assert.equal(f.retries(),1)}});
test("manual browser and purchase endpoints absent",async()=>{for(const p of ["/xhr","/synthetic-cycle","/purchase","/claim","/upload"])assert.equal((await candidateFetch(new Request("https://fixture.invalid"+p,{method:"POST"}),env)).status,404)});

test("missing acquisition or storage and throttle stop before execution",async()=>{
 for(const extra of [{readAcquisition:undefined},{storage:undefined},{readAcquisition:async()=>({...acquisition,allowedBrowserAcquisitions:0})}]){
  const f=fixture(extra);assert.equal((await candidateScheduled(f.controller,env,f.options)).status,"held");assert.equal(f.calls(),0);
 }
});
test("concurrent and same-slot execution cannot duplicate browser work",async()=>{
 const f=fixture();const r=await Promise.all([candidateScheduled(f.controller,env,f.options),candidateScheduled(f.controller,env,f.options)]);
 assert.equal(r.filter(x=>x.status==="passed").length,1);assert.equal(f.calls(),1);
 assert.equal((await candidateScheduled(f.controller,env,f.options)).status,"held");assert.equal(f.calls(),1);
});
test("uncertain outcome retains lock across later slots and restart",async()=>{
 const storage=memoryStorage();const a=fixture({storage,run:async()=>{throw Error("lost response")}});
 assert.equal((await candidateScheduled(a.controller,env,a.options)).status,"held");
 const next=now+900000,b=fixture({storage,clock:()=>next,readBudget:async()=>({...measurement,observedAt:next}),makeId:()=>"different-invocation"});b.controller.scheduledTime=next;
 assert.equal((await candidateScheduled(b.controller,env,b.options)).reason,"previous_cycle_unresolved");assert.equal(b.calls(),0);
});
test("closed receipt permits a different later slot but not replay",async()=>{
 const storage=memoryStorage(),a=fixture({storage});assert.equal((await candidateScheduled(a.controller,env,a.options)).status,"passed");
 const next=now+900000,b=fixture({storage,clock:()=>next,readBudget:async()=>({...measurement,observedAt:next}),makeId:()=>"next-invocation"});b.controller.scheduledTime=next;
 assert.equal((await candidateScheduled(b.controller,env,b.options)).status,"passed");assert.equal(b.calls(),1);
});
test("preflight change under acquired lock holds without invoking browser",async()=>{
 let reads=0;const f=fixture({readAcquisition:async()=>++reads===1?acquisition:{...acquisition,allowedBrowserAcquisitions:0}});
 assert.equal((await candidateScheduled(f.controller,env,f.options)).reason,"locked_preflight_changed");assert.equal(f.calls(),0);
});
