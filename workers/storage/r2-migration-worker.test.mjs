import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {handle} from "./r2-migration-worker.mjs";
const token="a".repeat(32),id="00000000-0000-4000-8000-000000000001";
const sha=async b=>createHash("sha256").update(b).digest("hex");
const req=(auth=token)=>new Request("https://fixture.invalid/migration-smoke",{method:"POST",headers:{Authorization:"Bearer "+auth}});
function fixture(){const store=new Map();let puts=0,deletes=0;
const bucket={head:async k=>store.has(k)?{size:store.get(k).length}:null,put:async(k,b,opts)=>{puts++;assert.equal(opts.sha256,await sha(b));if(store.has(k))return null;store.set(k,b.slice());return{}},get:async k=>{const b=store.get(k);return b?{size:b.length,arrayBuffer:async()=>b.buffer}:null},delete:async k=>{deletes++;store.delete(k)}};
return {store,bucket,get puts(){return puts},get deletes(){return deletes},env:{TEST_TOKEN:token,R2_TEST_MODE:"synthetic-only",R2_TEST:bucket}};}
const run=f=>handle(req(),f.env,()=>id,sha);
test("migration copy verifies both, retries without rewriting, conflict blocked, sources retained and fixtures deleted",async()=>{const f=fixture();const r=await run(f);assert.equal(r.status,200);const data=await r.json();for(const k of ["copiesVerified","retryVerified","conflictBlocked","sourcePreserved","cleanupVerified"])assert.equal(data[k],true);assert.equal(f.puts,2);assert.equal(f.deletes,2);assert.equal(f.store.size,0)});
test("preexisting key never modified",async()=>{const f=fixture();const k="if-storage-migration-smoke/"+id+"/a.bin",bytes=new Uint8Array([9]);f.store.set(k,bytes);assert.equal((await run(f)).status,502);assert.equal(f.puts,0);assert.equal(f.deletes,0);assert.equal(f.store.get(k),bytes)});
test("corrupt read blocks",async()=>{const f=fixture(),get=f.bucket.get;f.bucket.get=async k=>{const v=await get(k);return v?{...v,arrayBuffer:async()=>new Uint8Array(v.size).buffer}:null};assert.equal((await run(f)).status,502);assert.equal(f.store.size,0)});
test("missing token and live config blocked before writes",async()=>{const f=fixture();assert.equal((await handle(req("wrong"),f.env,()=>id,sha)).status,401);assert.equal((await handle(req(),{...f.env,R2_TEST_MODE:"live"},()=>id,sha)).status,503);assert.equal(f.puts,0)});
test("cleanup failure cannot pass",async()=>{const f=fixture();f.bucket.delete=async()=>{throw Error("test")};assert.equal((await run(f)).status,502)});

test("read exception after confirmed put still cleans created fixture",async()=>{const f=fixture();f.bucket.get=async()=>{throw Error("fixture")};assert.equal((await run(f)).status,502);assert.equal(f.store.size,0)});
