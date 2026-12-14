import test from "node:test";
import assert from "node:assert/strict";
import {fetchReservedStagingDossier,fetchNextReservedStagingDossier} from "./staging-dossier-client.mjs";
const secret="a".repeat(64),bypass="b".repeat(40),now=1700000000000,baseUrl="https://if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app";
const binding={jobId:"11111111-1111-4111-8111-111111111111",requestId:"22222222-2222-4222-8222-222222222222",leaseToken:"33333333-3333-4333-8333-333333333333",revision:4};
const dossier={passport:"SYNTHETIC123",kimlik:"",hasKimlik:false,kimlikExpirationDate:"",startDate:"2027-01-01",durationYears:2,birthDate:"2000-01-01",firstName:"Synthetic",lastName:"Example",gender:"Erkek",originalNationality:"Niger",nationalityCode:"NER",province:"Test Province",district:"Test District",address:"Test Quarter, Test Street, No: 1"};
const reply=(status,data)=>({status,text:async()=>JSON.stringify(data)});
const grant={protocol:"if-auto-preview-v1",status:"grant_issued",grant:"signed-grant-token-".padEnd(80,"x"),expiresAt:now+30000,canPurchase:false,canUpload:false};
const result={protocol:"if-auto-preview-v1",mode:"staging_reserved_dossier",dossier,providerMappingVerified:false,canPurchase:false,canUpload:false};
test("production domain is rejected before network access",async()=>{
 let calls=0;
 const out=await fetchReservedStagingDossier({baseUrl:"https://ifsigorta.com",allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,binding,now:()=>now,fetcher:async()=>{calls++;throw Error("must not call");}});
 assert.equal(out.reason,"invalid_staging_configuration");assert.equal(calls,0);assert.equal(out.canPurchase,false);assert.equal(out.canUpload,false);
});
test("arbitrary Vercel host and alternate port are rejected before sending the bearer secret",async()=>{
 let calls=0;
 const hostile="https://if-sigorta-portal-git-feature-if-auto-attacker.vercel.app";
 const a=await fetchReservedStagingDossier({baseUrl:hostile,allowedHost:new URL(hostile).hostname,secret,vercelBypass:bypass,binding,now:()=>now,fetcher:async()=>{calls++;throw Error("must not call");}});
 const b=await fetchReservedStagingDossier({baseUrl:baseUrl.replace(".vercel.app",".vercel.app:8443"),allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,binding,now:()=>now,fetcher:async()=>{calls++;throw Error("must not call");}});
 assert.equal(a.reason,"invalid_staging_configuration");assert.equal(b.reason,"invalid_staging_configuration");assert.equal(calls,0);
});
test("staging grant and dossier are fetched once with exact binding and no operational permissions",async()=>{
 const calls=[];
 const out=await fetchReservedStagingDossier({baseUrl,allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,binding,now:()=>now,fetcher:async(url,options)=>{
  calls.push({url:String(url),options});
  assert.equal(options.redirect,"error");assert.equal(options.cache,"no-store");assert.equal(options.headers.Authorization,"Bearer "+secret);assert.equal(options.headers["x-vercel-protection-bypass"],bypass);
  if(String(url).endsWith("/dossier-grant")){assert.deepEqual(JSON.parse(options.body),binding);return reply(200,grant);}
  assert(String(url).endsWith("/dossier"));
  assert.deepEqual(JSON.parse(options.body),{...binding,grant:grant.grant});
  return reply(200,result);
 }});
 assert.equal(out.status,"staging_dossier_ready");assert.equal(out.dossier.firstName,"Synthetic");assert.equal(calls.length,2);
 assert.equal(out.providerContacted,false);assert.equal(out.canPurchase,false);assert.equal(out.canUpload,false);assert.equal(out.automaticFinalizationAllowed,false);assert.equal(out.retryAllowed,false);
});
test("grant refusal or malformed success stops before dossier retrieval",async()=>{
 for(const response of [reply(409,{error:"reservation_unavailable"}),reply(200,{...grant,expiresAt:now-1})]){
  let calls=0;
  const out=await fetchReservedStagingDossier({baseUrl,allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,binding,now:()=>now,fetcher:async()=>{calls++;return response;}});
  assert.equal(out.status,"blocked");assert.equal(calls,1);assert.equal(out.canPurchase,false);assert.equal(out.canUpload,false);
 }
});
test("ambiguous dossier response is not retried and exposes no dossier data",async()=>{
 let calls=0;
 const out=await fetchReservedStagingDossier({baseUrl,allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,binding,now:()=>now,fetcher:async(url)=>{
  calls++;if(String(url).endsWith("/dossier-grant"))return reply(200,grant);throw Error("connection lost");
 }});
 assert.equal(out.reason,"dossier_read_uncertain");assert.equal(out.grantConsumedPossible,true);assert.equal(out.retryAllowed,false);assert.equal(calls,2);
 assert(!JSON.stringify(out).includes("SYNTHETIC123"));assert(!JSON.stringify(out).includes("Synthetic"));
});
test("wrong dossier shape is blocked without returning payload",async()=>{
 const out=await fetchReservedStagingDossier({baseUrl,allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,binding,now:()=>now,fetcher:async(url)=>String(url).endsWith("/dossier-grant")?reply(200,grant):reply(200,{...result,dossier:{...dossier,extra:"unexpected"}})});
 assert.equal(out.reason,"dossier_not_verified");assert(!("dossier" in out));assert.equal(out.canUpload,false);
});

test("claim idle does not request a grant or dossier",async()=>{
 let calls=0;
 const out=await fetchNextReservedStagingDossier({baseUrl,allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,now:()=>now,fetcher:async(url,options)=>{
  calls++;assert(String(url).endsWith("/claim"));assert.deepEqual(JSON.parse(options.body),{});
  return reply(200,{protocol:"if-auto-preview-v1",status:"idle",reason:"queue_empty",revision:4,canPurchase:false,canUpload:false});
 }});
 assert.equal(out.status,"idle");assert.equal(out.reason,"queue_empty");assert.equal(calls,1);assert.equal(out.canPurchase,false);
});
test("claim-to-dossier handshake performs exactly three requests and retains binding only in memory",async()=>{
 const calls=[];
 const claim={protocol:"if-auto-preview-v1",mode:"staging_reserved_job",status:"reserved",...binding,agentCode:"if_auto",canPurchase:false,canUpload:false};
 const out=await fetchNextReservedStagingDossier({baseUrl,allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,now:()=>now,fetcher:async(url,options)=>{
  calls.push(String(url));
  if(String(url).endsWith("/claim"))return reply(200,claim);
  if(String(url).endsWith("/dossier-grant"))return reply(200,grant);
  return reply(200,result);
 }});
 assert.equal(out.status,"staging_dossier_ready");assert.equal(calls.length,3);
 assert.deepEqual(out.binding,binding);assert.equal(out.reservationRetained,true);assert.equal(out.dossier.firstName,"Synthetic");
 assert.equal(out.canPurchase,false);assert.equal(out.canUpload,false);assert.equal(out.automaticFinalizationAllowed,false);assert.equal(out.retryAllowed,false);
});
test("ambiguous claim or invalid reserved binding stops without attempting grant",async()=>{
 for(const fetcher of [
  async()=>{throw Error("connection lost");},
  async()=>reply(200,{protocol:"if-auto-preview-v1",mode:"staging_reserved_job",status:"reserved",...binding,agentCode:"wrong",canPurchase:false,canUpload:false}),
  async()=>reply(409,{error:"reservation_changed",reservationRetained:true})
 ]){
  let calls=0;
  const out=await fetchNextReservedStagingDossier({baseUrl,allowedHost:new URL(baseUrl).hostname,secret,vercelBypass:bypass,now:()=>now,fetcher:async(...args)=>{calls++;return fetcher(...args);}});
  assert.equal(out.status,"blocked");assert.equal(out.retryAllowed,false);assert.equal(calls,1);assert.equal(out.canPurchase,false);assert.equal(out.reservationMayBeHeld,true);
 }
});
