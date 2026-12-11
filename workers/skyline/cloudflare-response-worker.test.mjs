import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {handle} from "./cloudflare-response-worker.mjs";
const src=await readFile(new URL("./cloudflare-response-worker.mjs",import.meta.url),"utf8");
const expected=JSON.parse(src.split("\n").find(l=>l.startsWith("const EXPECTED_PDFS=")).slice("const EXPECTED_PDFS=".length,-1));
const payload=()=>({formRules:true,ambiguousFormBlocked:true,annualPairMatched:true,responseTransfersVerified:true,duplicatePeriodBlocked:true,networkAttempts:0,historyRequests:1,pdfRequests:[1,1],responseBodyVerified:[false,true],transfers:expected.map(s=>Array.from(s,c=>c.charCodeAt(0))),syntheticOnly:true});
const req=(path="/response",method="POST",auth=true)=>new Request("https://fixture.invalid"+path,{method,headers:auth?{Authorization:"Bearer test"}:{}});
function mock(result=payload(),status=200){let calls=0,closes=0;return {get calls(){return calls},get closes(){return closes},env:{TEST_TOKEN:"test",BROWSER:{script:async(code,opts)=>{calls++;assert.equal(opts.recording,false);assert.equal(opts.library,"playwright");assert.ok(code.includes("route.fulfill"));return Response.json({success:true,result},{status,headers:{"cf-browser-session-id":"session","X-Browser-Ms-Used":"1200"}})},closeSession:async(id)=>{assert.equal(id,"session");closes++}}}}}
test("version and unauthorized never use browser",async()=>{const m=mock();assert.equal((await handle(req("/response","POST",false),m.env)).status,401);assert.equal((await (await handle(req("/version","GET"),m.env)).json()).version,"response-v1");assert.equal(m.calls,0)});
test("verified pair returns only lengths and flags",async()=>{const m=mock();const r=await handle(req(),m.env);assert.equal(r.status,200);const b=await r.json();assert.equal(b.nativeDownloadsVerified,false);assert.deepEqual(b.pdfBytes,expected.map(s=>s.length));assert.equal(b.transfers,undefined);assert.equal(m.closes,1)});
test("reject missing, swapped, duplicated, truncated, altered PDF",async()=>{for(const alter of [p=>p.transfers.pop(),p=>p.transfers.reverse(),p=>p.transfers[1]=p.transfers[0],p=>p.transfers[0].pop(),p=>p.transfers[0][0]=0]){const p=payload();alter(p);const m=mock(p);assert.equal((await handle(req(),m.env)).status,502);assert.equal(m.closes,1)}});
test("reject unexpected network or repeat download",async()=>{for(const p of [{...payload(),networkAttempts:1},{...payload(),pdfRequests:[2,1]}])assert.equal((await handle(req(),mock(p).env)).status,502)});
test("quota failure",async()=>{const m=mock({},429);assert.equal((await handle(req(),m.env)).status,429);assert.equal(m.closes,1)});
