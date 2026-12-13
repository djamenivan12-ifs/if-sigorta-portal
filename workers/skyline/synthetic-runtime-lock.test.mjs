import test from "node:test";
import assert from "node:assert/strict";
import {beginSyntheticCycle,finishSyntheticCycle} from "./synthetic-runtime-lock.mjs";
const memory=()=>{const m=new Map();let t=Promise.resolve();return {transaction(fn){const p=t.then(()=>fn({get:async k=>m.get(k),put:async(k,v)=>m.set(k,v)}));t=p.catch(()=>{});return p;}};};
const start=899000,id="fixture-first",args={id,now:start,slot:0};
const receipt={invocationId:id,startedAt:start,elapsedMs:1000,syntheticOnly:true,status:"passed",manualReviewRequired:false,browserAttempted:true,browserMs:800};
test("concurrent acquisition admits exactly one cycle",async()=>{const s=memory();const all=await Promise.all(Array.from({length:20},(_,i)=>beginSyntheticCycle(s,{...args,id:"fixture-"+i})));assert.equal(all.filter(x=>x.status==="acquired").length,1);});
test("closure requires owner, verified receipt and no manual review; no time release",async()=>{const s=memory();assert.equal((await beginSyntheticCycle(s,args)).status,"acquired");for(const bad of [{...receipt,manualReviewRequired:true},{...receipt,status:"failed"},{...receipt,browserMs:null},{...receipt,startedAt:0}])assert.equal((await finishSyntheticCycle(s,{id,now:start+1000,receipt:bad})).status,"held");assert.equal((await beginSyntheticCycle(s,{id:"fixture-later",now:9000000,slot:10})).reason,"previous_cycle_unresolved");assert.equal((await finishSyntheticCycle(s,{id,now:start+1000,receipt})).status,"closed");assert.equal((await beginSyntheticCycle(s,{id:"fixture-next",now:900001,slot:1})).reason,"browser_cooldown");assert.equal((await beginSyntheticCycle(s,{id:"fixture-next",now:920000,slot:1})).status,"acquired");});
test("invalid or missing storage fails closed",async()=>{assert.equal((await beginSyntheticCycle(null,args)).status,"held");assert.equal((await beginSyntheticCycle({transaction:async()=>{throw Error("private");}},args)).reason,"lock_unavailable");assert.equal((await beginSyntheticCycle(memory(),{...args,slot:1})).reason,"invalid_lock_context");});

import {inspectSyntheticRuntimeLock} from "./synthetic-runtime-lock.mjs";
test("read-only status is fixed and does not disclose invocation ID",async()=>{
 const s=memory();assert.equal((await inspectSyntheticRuntimeLock({get:k=>s.transaction(tx=>tx.get(k))})).state,"unused");
 await beginSyntheticCycle(s,args);
 const result=await inspectSyntheticRuntimeLock({get:k=>s.transaction(tx=>tx.get(k))});
 assert.equal(result.state,"running");assert(!JSON.stringify(result).includes(id));
 assert.equal((await inspectSyntheticRuntimeLock({get:async()=>({state:"corrupt"})})).state,"unknown");
 assert.equal((await beginSyntheticCycle(s,{...args,id:"fixture-second"})).reason,"previous_cycle_unresolved");
});
