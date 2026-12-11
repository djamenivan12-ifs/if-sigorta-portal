import test from "node:test";
import assert from "node:assert/strict";
import {compareObservedPdf} from "./download-response-comparison.mjs";
const good=()=>Buffer.from("%PDF-1.4\nSYNTHETIC\n%%EOF\n");
function fixture(){
 const bytes=good();let reads=0;
 const req={method:()=>"GET",resourceType:()=>"xhr",redirectedFrom:()=>null,sizes:async()=>({responseBodySize:bytes.length})};
 const response={request:()=>req,status:()=>200,fromServiceWorker:()=>false,url:()=>"https://example.invalid/private?id=secret",headerValue:async n=>n==="content-type"?"application/pdf":n==="content-length"?String(bytes.length):null,finished:async()=>null,body:async()=>{reads++;return bytes}};
 const input={responses:[response],downloads:[{}],readFileBytes:async()=>good()};
 return{input,response,req,get reads(){return reads}};
}
test("exact bytes and no sensitive result",async()=>{const f=fixture();const r=await compareObservedPdf(f.input);assert.equal(r.status,"passed");assert.equal(r.byteMatch,true);assert.equal(r.semanticIdentityVerified,false);assert.equal(f.reads,1);assert.doesNotMatch(JSON.stringify(r),/private|secret|SYNTHETIC/)});
test("ambiguous and incomplete before body",async()=>{for(const patch of [{overflow:true},{metadataIncomplete:true},{downloads:[{},{}]},{responses:[]}]){const f=fixture();assert.equal((await compareObservedPdf({...f.input,...patch})).status,"blocked");assert.equal(f.reads,0)}});
test("unexpected method, size and content encoding blocked before body",async()=>{for(const alter of [f=>f.req.method=()=>"POST",f=>f.req.sizes=async()=>({responseBodySize:20*1024*1024}),f=>f.response.headerValue=async n=>n==="content-type"?"application/pdf":n==="content-encoding"?"gzip":null]){const f=fixture();alter(f);assert.equal((await compareObservedPdf(f.input)).status,"blocked");assert.equal(f.reads,0)}});
test("different PDF bytes fail",async()=>{const f=fixture();f.input.readFileBytes=async()=>Buffer.from("%PDF-1.4\nSYNTHETIX\n%%EOF\n");assert.equal((await compareObservedPdf(f.input)).reason,"response_file_mismatch")});
test("no redirect or service worker response",async()=>{for(const alter of [f=>f.req.redirectedFrom=()=>({}),f=>f.response.fromServiceWorker=()=>true]){const f=fixture();alter(f);assert.equal((await compareObservedPdf(f.input)).status,"blocked");assert.equal(f.reads,0)}});
