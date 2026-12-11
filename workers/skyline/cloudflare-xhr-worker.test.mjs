import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {handle} from "./cloudflare-xhr-worker.mjs";
const src=await readFile(new URL("./cloudflare-xhr-worker.mjs",import.meta.url),"utf8");
const pdfs=JSON.parse(src.split("\n").find(l=>l.startsWith("const EXPECTED_PDFS=")).slice("const EXPECTED_PDFS=".length,-1));
const payload=()=>({formRules:true,ambiguousFormBlocked:true,annualPairMatched:true,responseTransfersVerified:true,duplicatePeriodBlocked:true,networkAttempts:0,historyRequests:1,pdfRequests:[1,1],jsonRequests:[1,1],responseBodyVerified:[false,false],xhrCaptureVerified:[true,true],transfers:pdfs.map(s=>Array.from(s,c=>c.charCodeAt(0))),syntheticOnly:true});
const req=(path="/xhr",method="POST",auth=true)=>new Request("https://fixture.invalid"+path,{method,headers:auth?{Authorization:"Bearer test"}:{}});
function fixture(result=payload(),status=200){let calls=0,closes=0;return {get calls(){return calls},get closes(){return closes},env:{TEST_TOKEN:"test",BROWSER:{script:async(code,opts)=>{calls++;assert.equal(opts.recording,false);assert.ok(code.includes("XMLHttpRequest"));return Response.json({success:status===200,result},{status,headers:{"cf-browser-session-id":"s","X-Browser-Ms-Used":"1000"}})},closeSession:async()=>{closes++}}}}}
test("version and auth avoid browser",async()=>{const f=fixture();assert.equal((await handle(req("/xhr","POST",false),f.env)).status,401);assert.equal((await (await handle(req("/version","GET"),f.env)).json()).version,"xhr-v1");assert.equal(f.calls,0)});
test("passive XHR bytes verified, no data leaked",async()=>{const f=fixture();const r=await handle(req(),f.env);assert.equal(r.status,200);const b=await r.json();assert.deepEqual(b.pdfBytes,pdfs.map(s=>s.length));assert.equal(b.transfers,undefined);assert.equal(b.nativeDownloadsVerified,false);assert.equal(f.closes,1)});
test("response body alone works",async()=>{const f=fixture({...payload(),responseBodyVerified:[true,true],xhrCaptureVerified:[false,false]});assert.equal((await handle(req(),f.env)).status,200)});
test("reject unsupported or corrupt transfer, duplicate requests and network attempts",async()=>{for(const alter of [p=>p.xhrCaptureVerified[0]=false,p=>p.transfers[0].pop(),p=>p.transfers.reverse(),p=>p.pdfRequests[0]=2,p=>p.jsonRequests[1]=2,p=>p.networkAttempts=1]){const p=payload();alter(p);const f=fixture(p);assert.equal((await handle(req(),f.env)).status,502);assert.equal(f.closes,1)}});
test("quota failure",async()=>{const f=fixture({},429);assert.equal((await handle(req(),f.env)).status,429);assert.equal(f.closes,1)});
