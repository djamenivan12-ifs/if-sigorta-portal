import test from "node:test";
import assert from "node:assert/strict";
import {handle} from "./r2-smoke-worker.mjs";
const token="a".repeat(32),id="00000000-0000-4000-8000-000000000001";
const req=(path="/r2-smoke",method="POST",auth=token)=>new Request("https://fixture.invalid"+path,{method,headers:{Authorization:"Bearer "+auth}});
function fixture(){
 const store=new Map();let calls=0;
 const bucket={head:async k=>{calls++;return store.has(k)?{size:store.get(k).length}:null},put:async(k,b)=>{calls++;if(store.has(k))return null;store.set(k,b.slice());return{}},get:async k=>{calls++;const v=store.get(k);return v?{size:v.length,arrayBuffer:async()=>v.buffer}:null},delete:async k=>{calls++;store.delete(k)}};
 return {store,bucket,get calls(){return calls},env:{TEST_TOKEN:token,R2_TEST_MODE:"synthetic-only",R2_TEST:bucket}};
}
test("auth, version, config gates no bucket access",async()=>{const f=fixture();assert.equal((await handle(req("/r2-smoke","POST","wrong"),f.env)).status,401);assert.equal((await handle(req("/version","GET"),f.env)).status,200);assert.equal((await handle(req(),{...f.env,R2_TEST_MODE:"live"})).status,503);assert.equal(f.calls,0)});
test("exact roundtrip then verified cleanup",async()=>{const f=fixture();const r=await handle(req(),f.env,()=>id);assert.equal(r.status,200);assert.equal((await r.json()).cleanupVerified,true);assert.equal(f.store.size,0)});
test("collision does not overwrite or delete",async()=>{const f=fixture();const key="if-storage-smoke/"+id+".txt";const existing=new Uint8Array([1]);f.store.set(key,existing);assert.equal((await handle(req(),f.env,()=>id)).status,409);assert.equal(f.store.get(key),existing)});
test("corrupt read fails and cleans fixture",async()=>{const f=fixture();const get=f.bucket.get;f.bucket.get=async k=>{const obj=await get(k);return {...obj,arrayBuffer:async()=>new Uint8Array(obj.size).buffer}};assert.equal((await handle(req(),f.env,()=>id)).status,502);assert.equal(f.store.size,0)});
test("delete failure never claims success",async()=>{const f=fixture();f.bucket.delete=async()=>{throw Error("fixture")};const r=await handle(req(),f.env,()=>id);assert.equal(r.status,502);assert.equal((await r.json()).cleanupVerified,false)});
