import test from "node:test";
import assert from "node:assert/strict";
import {scopeSessionState,rehearseSession} from "./session-rehearsal.mjs";
const good={url:"https://skylinegroupsigorta.com/",loginVisible:false,challengeVisible:false,authenticatedMarkerVisible:true};
const expired={...good,url:"https://skylinegroupsigorta.com/login",loginVisible:true,authenticatedMarkerVisible:false};
const state={cookies:[{domain:"skylinegroupsigorta.com",secure:true,name:"fixture",value:"synthetic"},{domain:"other.invalid",secure:true},{domain:"skylinegroupsigorta.com",secure:false}],origins:[{origin:"https://skylinegroupsigorta.com",localStorage:[]},{origin:"https://other.invalid",localStorage:[]}],unrelated:"not retained"};
test("scope excludes foreign and insecure state",()=>{const s=scopeSessionState(state);assert.equal(s.cookies.length,1);assert.equal(s.origins.length,1);assert.equal(s.unrelated,undefined);assert.throws(()=>scopeSessionState({cookies:[],origins:[]}));});
function fixture(initial=good,restored=good,fail=false){
 const calls=[];const first={storageState:async()=>{calls.push("capture");return state;},close:async()=>calls.push("close_first")};
 const second={close:async()=>calls.push("close_second")};
 return {calls,first,openFresh:async s=>{calls.push("restore");assert.equal(s.cookies.length,1);if(fail)throw Error("secret fixture");return second;},observe:async c=>{calls.push(c===first?"observe_first":"observe_second");return c===first?initial:restored;}};
}
test("one restoration after closing first context; no raw state returned",async()=>{const f=fixture();const r=await rehearseSession(f);assert.equal(r.status,"passed");assert.equal(r.sessionRestored,true);assert.equal(r.canPurchase,false);assert.equal(r.sessionPersistedToDisk,false);assert.deepEqual(f.calls,["observe_first","capture","close_first","restore","observe_second","close_second"]);assert.doesNotMatch(JSON.stringify(r),/synthetic|fixture/);});
test("expired initial session never captured",async()=>{const f=fixture(expired);const r=await rehearseSession(f);assert.equal(r.reason,"initial_expired");assert.deepEqual(f.calls,["observe_first","close_first"]);});
test("expired, challenge or foreign restored session stops without retry",async()=>{for(const [obs,reason] of [[expired,"restored_expired"],[{...good,challengeVisible:true},"restored_challenge"],[{...good,url:"https://other.invalid/"},"restored_unknown"]]){const f=fixture(good,obs);const r=await rehearseSession(f);assert.equal(r.reason,reason);assert.equal(r.sessionRestored,false);assert.equal(f.calls.filter(x=>x==="restore").length,1);assert.equal(f.calls.at(-1),"close_second");}});
test("restoration error is sanitized",async()=>{const f=fixture(good,good,true);const r=await rehearseSession(f);assert.equal(r.reason,"session_rehearsal_unavailable");assert.doesNotMatch(JSON.stringify(r),/secret fixture/);});
