import test from "node:test";
import assert from "node:assert/strict";
import {mintReservedDossierGrant,redeemReservedDossierGrant} from "./reserved-dossier-grant.mjs";
const key="a".repeat(64),now=1700000000000;
const binding={jobId:"00000000-0000-4000-8000-000000000001",requestId:"00000000-0000-4000-8000-000000000002",leaseToken:"00000000-0000-4000-8000-000000000003",revision:1};
function setup(){
 const seen=new Set();
 let reads=0;
 const deps={key,now,consumeOnce:async ({nonce})=>{if(seen.has(nonce))return false;seen.add(nonce);return true;},readCurrentReservation:async b=>{reads++;return JSON.stringify(b)===JSON.stringify(binding);}};
 return {deps,seen,reads:()=>reads};
}
test("one grant permits exactly one reserved read under concurrency, no other operation",async()=>{
 const {deps,reads}=setup();const token=mintReservedDossierGrant(binding,{key,now});
 const results=await Promise.all(Array.from({length:12},()=>redeemReservedDossierGrant(token,binding,deps)));
 assert.equal(results.filter(r=>r.status==="reserved_read_granted").length,1);
 assert.equal(reads(),1);
 for(const r of results){assert.equal(r.canPurchase,false);assert.equal(r.canUpload,false);assert.equal(r.retryAllowed,false);assert(!JSON.stringify(r).includes(binding.leaseToken));}
});
test("changed binding, tampering, expiry, future timestamp and wrong signing key are denied before any read",async()=>{
 const {deps,seen,reads}=setup();const token=mintReservedDossierGrant(binding,{key,now,ttlMs:1000});
 for(const b of [{...binding,revision:2},{...binding,jobId:binding.requestId},{...binding,requestId:binding.jobId},{...binding,leaseToken:binding.jobId},{...binding,action:"purchase"}])assert.equal((await redeemReservedDossierGrant(token,b,deps)).status,"denied");
 for(const d of [{...deps,now:now+1000},{...deps,now:now-1},{...deps,key:"b".repeat(64)}])assert.equal((await redeemReservedDossierGrant(token,binding,d)).status,"denied");
 assert.equal((await redeemReservedDossierGrant("x"+token,binding,deps)).status,"denied");
 assert.equal(seen.size,0);assert.equal(reads(),0);
});
test("closed or changed reservation consumes the grant and cannot be retried",async()=>{
 const {deps}=setup();const token=mintReservedDossierGrant(binding,{key,now});
 assert.equal((await redeemReservedDossierGrant(token,binding,{...deps,readCurrentReservation:async()=>false})).status,"denied");
 assert.equal((await redeemReservedDossierGrant(token,binding,deps)).status,"denied");
});
test("missing or failed replay storage and reservation checks fail closed",async()=>{
 const {deps,reads}=setup();const token=mintReservedDossierGrant(binding,{key,now});
 assert.equal((await redeemReservedDossierGrant(token,binding,{...deps,consumeOnce:undefined})).status,"denied");
 assert.equal((await redeemReservedDossierGrant(token,binding,{...deps,consumeOnce:async()=>{throw Error("storage");}})).status,"denied");
 assert.equal(reads(),0);
 assert.equal((await redeemReservedDossierGrant(token,binding,{...deps,readCurrentReservation:async()=>{throw Error("read");}})).status,"denied");
 assert.equal((await redeemReservedDossierGrant(token,binding,deps)).status,"denied");
 assert.throws(()=>mintReservedDossierGrant(binding,{key,now,ttlMs:60001}));
 assert.throws(()=>mintReservedDossierGrant({...binding,customer:"test"},{key,now}));
});

test("durable consumer receives the exact signed nonce, times and reservation binding",async()=>{
 const token=mintReservedDossierGrant(binding,{key,now,ttlMs:30000});
 const claims=JSON.parse(Buffer.from(token.split(".")[0],"base64url").toString("utf8"));
 let consumed;
 const result=await redeemReservedDossierGrant(token,binding,{key,now,
  consumeOnce:async value=>{consumed=value;return true;},
  readCurrentReservation:async current=>JSON.stringify(current)===JSON.stringify(binding)
 });
 assert.equal(result.status,"reserved_read_granted");
 assert.deepEqual(consumed,{nonce:claims.nonce,issuedAt:claims.issuedAt,expiresAt:claims.expiresAt,jobId:binding.jobId,requestId:binding.requestId,leaseToken:binding.leaseToken,revision:binding.revision});
});
