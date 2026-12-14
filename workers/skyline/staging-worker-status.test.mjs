import test from "node:test";
import assert from "node:assert/strict";
import { probeStagingWorkerStatus } from "./staging-worker-status-client.mjs";
import { stagingWorkerStatusResponse } from "./worker-status-contract.mjs";

const host="if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app";
const secret="a".repeat(64),bypass="b".repeat(40);
const config={baseUrl:`https://${host}`,allowedHost:host,secret,vercelBypass:bypass};
const endpoint=`https://${host}/api/if-auto/worker/status`;
const request=(auth=`Bearer ${secret}`,method="GET",url=endpoint)=>new Request(url,{method,headers:{Authorization:auth}});
const status={protocol:"if-auto-preview-v1",mode:"staging_status_only",stagingDatabaseConnected:true,
 enabled:false,workerReady:false,revision:4,queuedJobCount:1,canClaim:false,canPurchase:false,canUpload:false};

test("staging status response authenticates before reading and never claims",async()=>{
 let reads=0;
 const readStatus=async()=>{reads++;return {enabled:false,workerReady:false,revision:4,queuedJobCount:1,requestId:"PRIVATE"};};
 assert.equal((await stagingWorkerStatusResponse(request("Bearer wrong"),{secret,readStatus})).status,401);
 assert.equal((await stagingWorkerStatusResponse(request(undefined,"POST"),{secret,readStatus})).status,405);
 assert.equal((await stagingWorkerStatusResponse(request(undefined,"GET",endpoint+"?id=private"),{secret,readStatus})).status,404);
 assert.equal(reads,0);
 const response=await stagingWorkerStatusResponse(request(),{secret,readStatus});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.deepEqual(body,status);
 assert.equal(reads,1);
 assert.equal(response.headers.get("cache-control"),"private, no-store");
 assert.equal(JSON.stringify(body).includes("PRIVATE"),false);
});

test("status failures return no database details",async()=>{
 const failed=await stagingWorkerStatusResponse(request(),{secret,readStatus:async()=>{throw Error("PRIVATE DATABASE ERROR");}});
 assert.equal(failed.status,503);
 assert.equal(JSON.stringify(await failed.json()).includes("PRIVATE"),false);
 const malformed=await stagingWorkerStatusResponse(request(),{secret,readStatus:async()=>({enabled:false,workerReady:false,revision:-1,queuedJobCount:0})});
 assert.equal(malformed.status,503);
});

test("staging status client uses one read-only request to the exact preview host",async()=>{
 let calls=0;
 const result=await probeStagingWorkerStatus({...config,fetcher:async(url,options)=>{
  calls++;
  assert.equal(String(url),endpoint);
  assert.equal(options.method,"GET");assert.equal(options.body,undefined);assert.equal(options.redirect,"error");
  assert.equal(options.headers.Authorization,"Bearer "+secret);assert.equal(options.headers["x-vercel-protection-bypass"],bypass);
  return Response.json(status);
 }});
 assert.equal(calls,1);
 assert.equal(result.status,"connected_staging_status_only");
 assert.equal(result.queueState,"one_queued_job");
 assert.equal(result.canClaim,false);assert.equal(result.canPurchase,false);assert.equal(result.canUpload,false);
});

test("unsafe host, redirect, malformed status and uncertainty fail closed without retry",async()=>{
 let calls=0;
 assert.equal((await probeStagingWorkerStatus({...config,baseUrl:"https://attacker.example",fetcher:async()=>{calls++;}})).reason,"invalid_staging_configuration");
 const redirected=await probeStagingWorkerStatus({...config,fetcher:async()=>{calls++;return Response.redirect("https://attacker.example");}});
 assert.equal(redirected.reason,"status_endpoint_unavailable");
 const unsafe=await probeStagingWorkerStatus({...config,fetcher:async()=>{calls++;return Response.json({...status,canClaim:true});}});
 assert.equal(unsafe.reason,"status_response_unverified");
 assert.equal(calls,2);
});