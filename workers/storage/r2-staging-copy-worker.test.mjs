import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {handle} from "./r2-staging-copy-worker.mjs";
const origin="https://zgqbjbrsagsbliemytqo.supabase.co",path="/storage/v1/object/sign/insurance-documents/storage-migration-smoke/fixture.png",url=origin+path+"?token=a.b.c";
const expected=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2kAAAAASUVORK5CYII=","base64"),token="a".repeat(32),id="00000000-0000-4000-8000-000000000001";
const sha=async b=>createHash("sha256").update(b).digest("hex");
function fixture(){const store=new Map();let calls=0,puts=0;const bucket={head:async k=>store.has(k)?{}:null,put:async(k,b)=>{puts++;if(store.has(k))return null;store.set(k,b.slice());return{}},get:async k=>{const b=store.get(k);return b?{size:b.length,arrayBuffer:async()=>b.buffer}:null},delete:async k=>{store.delete(k)}};
return {store,get calls(){return calls},get puts(){return puts},env:{TEST_TOKEN:token,R2_TEST_MODE:"synthetic-only",R2_TEST:bucket},fetcher:async(u,init)=>{calls++;assert.equal(u,url);assert.equal(init.redirect,"manual");return new Response(expected,{headers:{"content-type":"image/png"}})}}}
const req=(signedUrl=url,auth=token)=>new Request("https://fixture.invalid/staging-copy-smoke",{method:"POST",headers:{Authorization:"Bearer "+auth},body:JSON.stringify({signedUrl})});
const run=(f,r=req(),fetcher=f.fetcher)=>handle(r,f.env,()=>id,sha,fetcher);
test("exact fixture fetched twice then copied and cleaned",async()=>{const f=fixture();const r=await run(f);assert.equal(r.status,200);assert.equal(f.calls,2);assert.equal(f.puts,1);assert.equal(f.store.size,0);const d=await r.json();assert.equal(d.sourcePreserved,true);assert.equal(d.productionTouched,false);assert.doesNotMatch(JSON.stringify(d),/a\.b\.c/)});
test("wrong auth, host, path or query rejected before network",async()=>{const f=fixture();assert.equal((await run(f,req(url,"bad"))).status,401);for(const u of ["https://evil.invalid"+path+"?token=a.b.c",origin+path+"/other?token=a.b.c",url+"&x=1",url+"#x"])assert.equal((await run(f,req(u))).status,400);assert.equal(f.calls,0);assert.equal(f.puts,0)});
test("unexpected source bytes and excessive response blocked before R2 writes",async()=>{for(const bytes of [new Uint8Array(512),new Uint8Array(513)]){const f=fixture();assert.equal((await run(f,req(),async()=>new Response(bytes,{headers:{"content-type":"image/png"}}))).status,502);assert.equal(f.puts,0)}});
test("failed source recheck still deletes test copy",async()=>{const f=fixture();let n=0;const r=await run(f,req(),async()=>++n===1?new Response(expected,{headers:{"content-type":"image/png"}}):new Response("",{status:403}));assert.equal(r.status,502);assert.equal(f.store.size,0)});

test("manual redirects are rejected before copying",async()=>{const f=fixture();const r=await run(f,req(),async()=>new Response(null,{status:302,headers:{location:"https://elsewhere.invalid/"}}));assert.equal(r.status,502);assert.equal(f.puts,0)});
