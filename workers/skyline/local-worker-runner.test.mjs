import test from "node:test";
import assert from "node:assert/strict";
import {runLocalQuoteJob} from "./local-worker-runner.mjs";
const secret="a".repeat(64),baseUrl="http://127.0.0.1:12345";
const jobId="11111111-1111-1111-1111-111111111111",requestId="22222222-2222-2222-2222-222222222222",leaseToken="33333333-3333-3333-3333-333333333333";
const queue={protocol:"if-auto-preview-v1",mode:"queue_preview",reason:"candidate_visible",candidate:{jobId,requestId},revision:1,canClaim:false,canPurchase:false,canUpload:false};
test("remote URL refused and no retry on ambiguous reservation",async()=>{
 let calls=0;
 const fetcher=async()=>{calls++;return Response.json(queue);};
 assert.equal((await runLocalQuoteJob({baseUrl:"https://ifsigorta.com",secret,fetcher})).reason,"invalid_local_configuration");assert.equal(calls,0);
 const out=await runLocalQuoteJob({baseUrl,secret,fetcher:async(u,o)=>{calls++;assert.equal(o.redirect,"error");if(u.pathname.endsWith("/queue"))return Response.json(queue);throw Error("lost");}});
 assert.equal(out.status,"blocked");assert.equal(out.retryAllowed,false);assert.equal(out.manualReviewRequired,true);assert.equal(calls,2);
});
test("no dossier retrieval after claim conflict; retained reservation on invalid dossier",async()=>{
 let calls=0;
 const first=await runLocalQuoteJob({baseUrl,secret,fetcher:async(u)=>{calls++;return u.pathname.endsWith("/queue")?Response.json(queue):Response.json({}, {status:409});}});
 assert.equal(first.status,"idle");assert.equal(calls,2);
 const second=await runLocalQuoteJob({baseUrl,secret,fetcher:async(u)=>u.pathname.endsWith("/queue")?Response.json(queue):u.pathname.endsWith("/local-claim")?Response.json({protocol:"if-auto-preview-v1",mode:"local_test_reservation",reservation:{jobId,requestId,leaseToken,agentCode:"if_auto"},canPurchase:false,canUpload:false}):Response.json({})});
 assert.equal(second.status,"blocked");assert.equal(second.reservationRetained,true);assert(!JSON.stringify(second).includes(leaseToken));
});
