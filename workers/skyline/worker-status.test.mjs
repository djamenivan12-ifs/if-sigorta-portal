import test from "node:test";
import assert from "node:assert/strict";
import {workerStatusResponse} from "./worker-status-contract.mjs";
import {probeWorkerStatus} from "./worker-status-client.mjs";
const secret="a".repeat(64),url="https://example.invalid/api/if-auto/status";
const request=(token=secret,method="GET",path=url)=>new Request(path,{method,headers:{Authorization:"Bearer "+token}});
test("authentication precedes data access, methods and extra query rejected",async()=>{
 let calls=0;
 const cfg={secret,readStatus:async()=>{calls++;return {enabled:true,workerReady:true,revision:4,private:"NEVER_EXPORT"};}};
 assert.equal((await workerStatusResponse(request("wrong"),cfg)).status,401);
 assert.equal((await workerStatusResponse(request(secret,"POST"),cfg)).status,405);
 assert.equal((await workerStatusResponse(request(secret,"GET",url+"?requestId=1"),cfg)).status,404);
 assert.equal(calls,0);
 const r=await workerStatusResponse(request(),cfg);
 const body=await r.json();
 assert.equal(body.enabled,true);assert.equal(body.workerReady,false);assert.equal(body.canClaim,false);assert.equal(body.canPurchase,false);assert.equal(body.canUpload,false);
 assert(!JSON.stringify(body).includes("NEVER_EXPORT"));
 assert.equal(r.headers.get("cache-control"),"private, no-store");
 assert.equal((await workerStatusResponse(request(),{...cfg,secret:""})).status,503);
});
test("client never follows redirects or accepts unsafe capability responses",async()=>{
 const cfg={baseUrl:"https://example.invalid",secret,fetcher:async(u,o)=>{
  assert.equal(o.redirect,"error");
  return workerStatusResponse(new Request(u,o),{secret,readStatus:async()=>({enabled:false,workerReady:false,revision:0})});
 }};
 assert.equal((await probeWorkerStatus(cfg)).status,"connected_status_only");
 assert.equal((await probeWorkerStatus({...cfg,baseUrl:"http://example.invalid"})).reason,"invalid_base_url");
 assert.equal((await probeWorkerStatus({...cfg,fetcher:async()=>Response.json({canPurchase:true})})).reason,"unexpected_response");
 assert.equal((await probeWorkerStatus({...cfg,fetcher:async()=>Response.redirect("https://other.invalid")})).reason,"http_302");
});
