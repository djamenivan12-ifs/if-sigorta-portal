import test from "node:test";
import assert from "node:assert/strict";
import {consumeOnce,consumeHostedLoginPermit} from "./hosted-login-permit.mjs";
function fakeStorage(){
 const state=new Map();let tail=Promise.resolve();
 return {state,transaction(fn){const pending=tail.then(async()=>{const draft=new Map(state);const result=await fn({get:async k=>draft.get(k),put:async(k,v)=>draft.set(k,v)});state.clear();for(const [k,v] of draft)state.set(k,v);return result;});tail=pending.catch(()=>{});return pending;}};
}
test("concurrent callers and restarted wrapper share exactly one consumed permit",async()=>{const s=fakeStorage();const results=await Promise.all(Array.from({length:20},()=>consumeOnce(s)));assert.equal(results.filter(Boolean).length,1);assert.equal(await consumeOnce({transaction:s.transaction}),false);assert.equal(s.state.size,1);});
test("missing storage and transaction exceptions fail closed",async()=>{assert.equal(await consumeOnce(null),false);assert.equal(await consumeOnce({transaction:async()=>{throw Error("private");}}),false);assert.equal(await consumeOnce({transaction:async()=>null}),false);});
test("namespace uses one fixed id, rejects uncertain or nonboolean outcome",async()=>{const ids=[];const s=fakeStorage();const ns={idFromName:n=>{ids.push(n);return n;},get:()=>({consume:()=>consumeOnce(s)})};assert.equal(await consumeHostedLoginPermit(ns),true);assert.equal(await consumeHostedLoginPermit(ns),false);assert.equal(ids[0],ids[1]);assert.equal(await consumeHostedLoginPermit(null),false);assert.equal(await consumeHostedLoginPermit({...ns,get:()=>({consume:async()=>"true"})}),false);});
