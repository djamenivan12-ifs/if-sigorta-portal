import test from "node:test";
import assert from "node:assert/strict";
import {readSyntheticPdfResponse} from "./synthetic-response-transport.mjs";
const endpoint="https://api.invalid/pdf";
function fixture(){
 const bytes=Buffer.from("%PDF-1.4\nSYNTHETIC\n%%EOF\n");let reads=0;
 const req={method:()=>"GET",resourceType:()=>"xhr",redirectedFrom:()=>null,sizes:async()=>({responseBodySize:bytes.length+2})};
 const res={url:()=>endpoint+"?fixture=1",request:()=>req,status:()=>200,fromServiceWorker:()=>false,headerValue:async n=>n==="content-type"?"application/pdf":n==="content-length"?String(bytes.length):null,finished:async()=>null,body:async()=>{reads++;return bytes}};
 return {bytes,req,res,get reads(){return reads}};
}
test("valid candidate with differing network counter",async()=>{const f=fixture();const r=await readSyntheticPdfResponse([f.res],{endpoint});assert.equal(r.status,"candidate");assert.deepEqual(r.bytes,f.bytes);assert.equal(r.semanticIdentityVerified,false);assert.equal(r.networkMatchesDeclared,false)});
test("reject unapproved origin/path and real endpoints before body",async()=>{for(const url of ["https://api.invalid.evil.test/pdf","https://api.invalid/pdf/extra","http://api.invalid/pdf","https://real.example/pdf"]){const f=fixture();f.res.url=()=>url;assert.equal((await readSyntheticPdfResponse([f.res],{endpoint})).status,"blocked");assert.equal(f.reads,0)}const f=fixture();f.res.url=()=>"https://real.example/pdf";assert.equal((await readSyntheticPdfResponse([f.res],{endpoint:"https://real.example/pdf"})).status,"blocked");assert.equal(f.reads,0)});
test("reject ambiguous, post, partial, absent or excessive length before reading",async()=>{const f=fixture();assert.equal((await readSyntheticPdfResponse([f.res,f.res],{endpoint})).status,"blocked");for(const change of [x=>x.req.method=()=>"POST",x=>x.res.status=()=>206,x=>x.res.headerValue=async n=>n==="content-type"?"application/pdf":null,x=>x.req.sizes=async()=>({responseBodySize:11*1024*1024})]){const x=fixture();change(x);assert.equal((await readSyntheticPdfResponse([x.res],{endpoint})).status,"blocked");assert.equal(x.reads,0)}});
test("reject truncated or invalid PDF",async()=>{for(const body of [x=>x.bytes.subarray(0,-1),x=>Buffer.alloc(x.bytes.length)]){const f=fixture();f.res.body=async()=>body(f);assert.equal((await readSyntheticPdfResponse([f.res],{endpoint})).status,"blocked")}});
