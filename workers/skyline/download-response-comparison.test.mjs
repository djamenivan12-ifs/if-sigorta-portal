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

test("network counter mismatch is diagnostic if content length and exact bytes agree",async()=>{const f=fixture();f.req.sizes=async()=>({responseBodySize:good().length+17});const r=await compareObservedPdf(f.input);assert.equal(r.status,"passed");assert.equal(r.sizeDiagnostics.networkMatchesDeclared,false);assert.equal(r.sizeDiagnostics.declaredMatchesFile,true);assert.equal(f.reads,1)});
test("network discrepancy does not excuse different response bytes",async()=>{const f=fixture();f.req.sizes=async()=>({responseBodySize:good().length+17});f.response.body=async()=>Buffer.from("%PDF-1.4\nSYNTHETIX\n%%EOF\n");assert.equal((await compareObservedPdf(f.input)).reason,"response_file_mismatch")});
test("declared length must match native file",async()=>{const f=fixture();f.response.headerValue=async n=>n==="content-type"?"application/pdf":n==="content-length"?String(good().length+1):null;const r=await compareObservedPdf(f.input);assert.equal(r.reason,"declared_file_size_mismatch");assert.equal(f.reads,0)});
test("without declared length a network mismatch remains blocked",async()=>{const f=fixture();f.response.headerValue=async n=>n==="content-type"?"application/pdf":null;f.req.sizes=async()=>({responseBodySize:good().length+1});assert.equal((await compareObservedPdf(f.input)).reason,"unconfirmed_payload_size");assert.equal(f.reads,0)});
test("partial response header, oversized counter and truncated body rejected",async()=>{const a=fixture();const original=a.response.headerValue;a.response.headerValue=async n=>n==="content-range"?"bytes 0-20/100":original(n);assert.equal((await compareObservedPdf(a.input)).reason,"partial_response");assert.equal(a.reads,0);const b=fixture();b.req.sizes=async()=>({responseBodySize:11*1024*1024});assert.equal((await compareObservedPdf(b.input)).reason,"invalid_network_size");assert.equal(b.reads,0);const c=fixture();c.response.body=async()=>good().subarray(0,-3);assert.equal((await compareObservedPdf(c.input)).reason,"invalid_response_pdf")});
