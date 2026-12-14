import {randomBytes,randomUUID} from "node:crypto";
import {createServer} from "node:net";
import {createServer as createHttpServer} from "node:http";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import assert from "node:assert/strict";
import {probeWorkerStatus} from "./worker-status-client.mjs";
import {simulateReservedDossierQuote} from "./simulate-dossier-quote.mjs";
import {runLocalQuoteJob} from "./local-worker-runner.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const port=await new Promise((resolve,reject)=>{
 const s=createServer();
 s.once("error",reject);
 s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(err=>err?reject(err):resolve(p));});
});
const secret=randomBytes(32).toString("hex");
const useFlow=process.argv.includes("--quote-flow");
const useDossier=process.argv.includes("--dossier")||useFlow;
const useClaim=process.argv.includes("--claim")||useDossier;
const useQueue=process.argv.includes("--queue")||useClaim;
const useDb=process.argv.includes("--database")||useQueue;
let fixture,db,dbUrl="",dbKey="",reads=0,denied=0,fixtureBroken=false;
if(useDb){
 db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,raw_app_meta_data jsonb);");
  await db.exec(await readFile(new URL("../../supabase/migrations/20261211130000_if_auto_control.sql",import.meta.url),"utf8"));
  // This is the exact readiness column used by the queue migration.
  if(useQueue){
   await db.exec("create table public.insurance_requests(id uuid primary key,status text not null,assigned_agent_id uuid,source text not null);create table public.payments(request_id uuid references public.insurance_requests(id),status text not null);");
   await db.exec(await readFile(new URL("../../supabase/migrations/20261211140000_if_auto_queue.sql",import.meta.url),"utf8"));
  }else await db.exec("alter table public.if_auto_settings add column worker_ready boolean not null default false");
  if(useDossier){
   await db.exec("alter table insurance_requests add column passport_number text, add column kimlik_number text, add column has_kimlik boolean, add column kimlik_expiration_date date, add column insurance_start_date date, add column insurance_duration_years integer, add column client_snapshot jsonb; create table provinces(id int primary key,name text);create table districts(id int primary key,name text,province_id int);create table neighborhoods(id int primary key,name text,district_id int);insert into provinces values(1,'TEST PROVINCE');insert into districts values(2,'TEST DISTRICT',1);insert into neighborhoods values(3,'TEST QUARTER',2);");
  }
  dbKey=randomBytes(32).toString("hex");
  fixture=createHttpServer(async(req,res)=>{
   const u=new URL(req.url,"http://127.0.0.1");
   res.setHeader("Content-Type","application/json");
   if(useClaim&&u.pathname==="/rest/v1/rpc/reserve_if_auto_job"){
    if(req.method!=="POST"||req.headers.apikey!==dbKey||req.headers.authorization!=="Bearer "+dbKey){denied++;res.writeHead(403);res.end('{"message":"blocked"}');return;}
    try{
     const chunks=[];for await(const chunk of req)chunks.push(chunk);
     const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
     if(Object.keys(body).length!==1||typeof body.p_request_id!=="string")throw Error("invalid");
     const result=(await db.query("select public.reserve_if_auto_job($1) as result",[body.p_request_id])).rows[0].result;
     res.writeHead(200);res.end(JSON.stringify(result));
    }catch{res.writeHead(500);res.end('{"message":"unavailable"}');}
    return;
   }
   if(useDossier&&u.pathname==="/rest/v1/if_auto_jobs"&&u.searchParams.get("state")==="eq.reserved"){
    const q=u.searchParams,eq=k=>q.get(k)?.slice(3);
    const valid=req.method==="GET"&&req.headers.apikey===dbKey&&req.headers.authorization==="Bearer "+dbKey&&q.get("select")==="id,request_id,setting_revision,lease_token,insurance_requests!inner(status,assigned_agent_id,source,passport_number,kimlik_number,has_kimlik,kimlik_expiration_date,insurance_start_date,insurance_duration_years,client_snapshot,payments!inner(status))"&&q.get("agent_code")==="eq.if_auto"&&q.get("insurance_requests.status")==="eq.payment_confirmed"&&q.get("insurance_requests.assigned_agent_id")==="is.null"&&q.get("insurance_requests.payments.status")==="eq.confirmed"&&q.get("limit")==="2"&&["id","request_id","setting_revision"].every(k=>q.get(k)?.startsWith("eq."));
    if(!valid){denied++;res.writeHead(403);res.end('{"message":"blocked"}');return;}
    reads++;
    try{
     const rows=(await db.query("select j.id,j.request_id,j.setting_revision::int as setting_revision,j.lease_token,jsonb_build_object('status',r.status,'assigned_agent_id',r.assigned_agent_id,'source',r.source,'passport_number',r.passport_number,'kimlik_number',r.kimlik_number,'has_kimlik',r.has_kimlik,'kimlik_expiration_date',r.kimlik_expiration_date,'insurance_start_date',r.insurance_start_date,'insurance_duration_years',r.insurance_duration_years,'client_snapshot',r.client_snapshot,'payments',(select jsonb_agg(jsonb_build_object('status',p.status)) from payments p where p.request_id=r.id and p.status='confirmed')) as insurance_requests from if_auto_jobs j join insurance_requests r on r.id=j.request_id where j.id=$1 and j.request_id=$2 and j.setting_revision=$3 and j.agent_code='if_auto' and j.state='reserved' and r.status='payment_confirmed' and r.assigned_agent_id is null and exists(select 1 from payments p where p.request_id=r.id and p.status='confirmed')",[eq("id"),eq("request_id"),Number(eq("setting_revision"))])).rows;
     res.writeHead(200);res.end(JSON.stringify(rows));
    }catch{res.writeHead(500);res.end('{"message":"unavailable"}');}
    return;
   }
   if(useDossier&&["/rest/v1/provinces","/rest/v1/districts","/rest/v1/neighborhoods"].includes(u.pathname)){
    const table=u.pathname.split("/").at(-1),fields={provinces:"id,name",districts:"id,name,province_id",neighborhoods:"id,name,district_id"}[table];
    if(req.method!=="GET"||req.headers.apikey!==dbKey||req.headers.authorization!=="Bearer "+dbKey||u.searchParams.get("select")!==fields||u.searchParams.get("limit")!=="2"||!/^eq\.\d+$/u.test(u.searchParams.get("id")??"")){denied++;res.writeHead(403);res.end('{"message":"blocked"}');return;}
    reads++;
    try{const rows=(await db.query("select "+fields+" from "+table+" where id=$1",[Number(u.searchParams.get("id").slice(3))])).rows;res.writeHead(200);res.end(JSON.stringify(rows));}catch{res.writeHead(500);res.end('{"message":"unavailable"}');}
    return;
   }
   if(useQueue&&u.pathname==="/rest/v1/if_auto_jobs"){
    const q=u.searchParams;
    const valid=req.method==="GET"&&req.headers.apikey===dbKey&&req.headers.authorization==="Bearer "+dbKey&&q.get("select")==="id,request_id,insurance_requests!inner(status,assigned_agent_id,source,payments!inner(status))"&&q.get("agent_code")==="eq.if_auto"&&q.get("state")==="eq.queued"&&/^eq\.\d+$/u.test(q.get("setting_revision")??"")&&q.get("insurance_requests.status")==="eq.payment_confirmed"&&q.get("insurance_requests.assigned_agent_id")==="is.null"&&q.get("insurance_requests.source")==="in.(direct,partner)"&&q.get("insurance_requests.payments.status")==="eq.confirmed"&&q.get("order")==="created_at.asc,id.asc"&&q.get("limit")==="1";
    if(!valid){denied++;res.writeHead(403);res.end('{"message":"blocked"}');return;}
    reads++;
    try{
     const rows=(await db.query("select j.id,j.request_id,jsonb_build_object('status',r.status,'assigned_agent_id',r.assigned_agent_id,'source',r.source,'payments',(select jsonb_agg(jsonb_build_object('status',p.status)) from payments p where p.request_id=r.id and p.status='confirmed')) as insurance_requests from if_auto_jobs j join insurance_requests r on r.id=j.request_id where j.agent_code='if_auto' and j.state='queued' and j.setting_revision=$1 and r.status='payment_confirmed' and r.assigned_agent_id is null and r.source in ('direct','partner') and exists(select 1 from payments p where p.request_id=r.id and p.status='confirmed') order by j.created_at,j.id limit 1",[Number(q.get("setting_revision").slice(3))])).rows;
     res.writeHead(200);res.end(JSON.stringify(rows));
    }catch{res.writeHead(500);res.end('{"message":"unavailable"}');}
    return;
   }
   if(req.method!=="GET"||u.pathname!=="/rest/v1/if_auto_settings"||u.searchParams.get("select")!=="enabled,worker_ready,revision"||u.searchParams.get("agent_code")!=="eq.if_auto"||req.headers.apikey!==dbKey||req.headers.authorization!=="Bearer "+dbKey){
    denied++;res.writeHead(403);res.end('{"message":"blocked"}');return;
   }
   reads++;
   if(fixtureBroken){res.writeHead(404);res.end('{"message":"unavailable"}');return;}
   try{
    const row=(await db.query("select enabled,worker_ready,revision from public.if_auto_settings where agent_code='if_auto'")).rows[0];
    res.writeHead(200);res.end(JSON.stringify(row));
   }catch{res.writeHead(500);res.end('{"message":"unavailable"}');}
  });
  await new Promise((resolve,reject)=>{fixture.once("error",reject);fixture.listen(0,"127.0.0.1",resolve);});
  dbUrl="http://127.0.0.1:"+fixture.address().port;
 }catch{fixture?.close();await db.close();console.error("Isolated database fixture initialization failed.");process.exit(1);}
}

// Override inherited settings and keep every staging integration disabled in this local fixture.
const env={...process.env,IF_AUTO_LOCAL_BRIDGE:"1",IF_AUTO_WORKER_SECRET:secret,NEXT_TELEMETRY_DISABLED:"1",
 IF_AUTO_LOCAL_BRIDGE_DB:useDb?"1":"0",IF_AUTO_LOCAL_BRIDGE_CLAIM:useClaim?"1":"0",IF_AUTO_LOCAL_BRIDGE_DOSSIER:useDossier?"1":"0",IF_AUTO_TEST_DB_URL:dbUrl,IF_AUTO_TEST_DB_KEY:dbKey,
 IF_AUTO_WORKER_API_ENABLED:"",IF_AUTO_WORKER_TARGET:"",IF_AUTO_STAGING_SUPABASE_URL:"",IF_AUTO_STAGING_SUPABASE_SERVICE_KEY:"",IF_AUTO_GRANT_SIGNING_KEY:"",
 NEXT_PUBLIC_SUPABASE_URL:"",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"",SUPABASE_SERVICE_ROLE_KEY:"",
 RESEND_API_KEY:"",WHATSAPP_ACCESS_TOKEN:"",WHATSAPP_PHONE_NUMBER_ID:"",PAYMENT_REMINDER_CRON_SECRET:"",
 PAYMENT_REMINDERS_ENABLED_FROM:"",NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:"+port};
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",String(port)],{cwd:root,env,stdio:["ignore","pipe","pipe"],windowsHide:true});
let exited=false,spawnFailed=false,output="";
child.on("error",()=>{spawnFailed=true;});
child.on("exit",()=>{exited=true;});
for(const stream of [child.stdout,child.stderr])stream.on("data",chunk=>{output=(output+chunk.toString()).slice(-12000);});
const baseUrl="http://127.0.0.1:"+port;
try{
 let result;
 for(let i=0;i<45;i++){
  if(exited||spawnFailed)break;
  result=await probeWorkerStatus({baseUrl,secret,allowLoopback:true});
  if(result.status==="connected_status_only")break;
  // Only connection startup or compilation is retried; no business operations.
  if(result.reason==="http_401"||result.reason==="unexpected_response")break;
  await delay(1000);
 }
 assert.equal(result?.status,"connected_status_only");
 const beforeWrong=reads;
 const wrong=await probeWorkerStatus({baseUrl,secret:"0".repeat(64),allowLoopback:true});
 assert.equal(wrong.reason,"http_401");
 assert.equal(reads,beforeWrong);
 const post=await fetch(baseUrl+"/api/if-auto/status",{method:"POST",headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(10000),redirect:"error"});
 assert.equal(post.status,405);
 const stagingStatus=await fetch(baseUrl+"/api/if-auto/worker/status",{headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(10000),redirect:"error"});
 assert.equal(stagingStatus.status,503);assert.deepEqual(await stagingStatus.json(),{error:"unavailable"});
 if(useDb){
  assert(reads>0);
  assert.equal(result.enabled,false);
  assert.equal(result.revision,0);
  const actor=randomBytes(16).toString("hex");
  const id=actor.slice(0,8)+"-"+actor.slice(8,12)+"-"+actor.slice(12,16)+"-"+actor.slice(16,20)+"-"+actor.slice(20);
  await db.query("insert into auth.users values($1,$2)",[id,JSON.stringify({role:"admin"})]);
  // Only the test harness changes the disposable database, not the worker.
  await db.query("select public.set_if_auto_enabled($1,true,0)",[id]);
  const updated=await probeWorkerStatus({baseUrl,secret,allowLoopback:true});
  assert.equal(updated.enabled,true);assert.equal(updated.revision,1);assert.equal(updated.canClaim,false);
  if(useQueue){
   const peek=async(token=secret)=>{
    const r=await fetch(baseUrl+"/api/if-auto/queue",{headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(10000)});
    return {status:r.status,body:await r.json()};
   };
   assert.equal((await peek()).body.reason,"gate_closed");
   const before=reads;assert.equal((await peek("0".repeat(64))).status,401);assert.equal(reads,before);
   await db.exec("update if_auto_settings set worker_ready=true where agent_code='if_auto'");
   const seed=async({paid=true,assigned=false,source="direct"}={})=>{
    const requestId=randomUUID();
    await db.query("insert into insurance_requests(id,status,assigned_agent_id,source) values($1,'payment_review',$2,$3)",[requestId,assigned?randomUUID():null,source]);
    if(useDossier){
     const snapshot={first_name:"TEST",last_name:"EXEMPLE",birth_date:"2000-01-01",gender:"male",nationality:"CG",province_id:1,district_id:2,neighborhood_id:3,street:"TEST STREET",building_number:"5",apartment_number:"2",whatsapp_number:"PRIVATE_TEST_MARKER"};
     if(source==="partner")Object.assign(snapshot,{province_name:"TEST PROVINCE",district_name:"TEST DISTRICT",neighborhood_name:"TEST QUARTER"});
     await db.query("update insurance_requests set passport_number='TEST123',kimlik_number=$2,has_kimlik=$3,kimlik_expiration_date=$4,insurance_start_date=$5,insurance_duration_years=$6,client_snapshot=$7 where id=$1",[requestId,source==="partner"?"99000000000":null,source==="partner",source==="partner"?"2025-01-01":null,source==="partner"?null:"2027-01-01",source==="partner"?2:1,JSON.stringify(snapshot)]);
    }
    await db.query("insert into payments values($1,$2)",[requestId,paid?"confirmed":"pending"]);
    await db.query("update insurance_requests set status='payment_confirmed' where id=$1",[requestId]);
    return requestId;
   };
   const unpaid=await seed({paid:false});
   const human=await seed({assigned:true});
   const stale=await seed();
   await db.query("update if_auto_jobs set setting_revision=0 where request_id=$1",[stale]);
   const first=await seed();
   const second=await seed({source:"partner"});
   const cancelled=await seed();
   await db.query("update insurance_requests set status='cancelled' where id=$1",[cancelled]);
   const peek1=await peek();
   assert.equal(peek1.status,200);assert.equal(peek1.body.candidate.requestId,first);
   assert.equal(peek1.body.canClaim,false);
   assert.equal((await db.query("select count(*)::int n from if_auto_jobs where state='reserved'")).rows[0].n,0);
   await db.query("update insurance_requests set assigned_agent_id=$2 where id=$1",[first,randomUUID()]);
   assert.equal((await peek()).body.candidate.requestId,second);
   await db.query("update insurance_requests set assigned_agent_id=$2 where id=$1",[second,randomUUID()]);
   assert.equal((await peek()).body.reason,"queue_empty");
   assert.equal((await db.query("select count(*)::int n from if_auto_jobs where request_id=$1",[human])).rows[0].n,0);
   assert.equal((await db.query("select state from if_auto_jobs where request_id=$1",[unpaid])).rows[0].state,"queued");
   if(useClaim){
    const target=await seed();
    const candidate=(await peek()).body;
    const body={...candidate.candidate,revision:candidate.revision};
    assert.equal(body.requestId,target);
    const claim=async(payload=body,token=secret)=>{
     const response=await fetch(baseUrl+"/api/if-auto/local-claim",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(10000)});
     return {status:response.status,body:await response.json()};
    };
    assert.equal((await claim(body,"0".repeat(64))).status,401);
    assert.equal((await claim({...body,revision:0})).status,409);
    assert.equal((await claim({...body,jobId:randomUUID()})).status,409);
    const claims=await Promise.all([claim(),claim()]);
    assert.deepEqual(claims.map(c=>c.status).sort(),[200,409]);
    const reservation=claims.find(c=>c.status===200).body;
    assert.equal(reservation.mode,"local_test_reservation");
    assert.equal(reservation.canPurchase,false);assert.equal(reservation.canUpload,false);
    const row=(await db.query("select state,lease_token from if_auto_jobs where request_id=$1",[target])).rows[0];
    assert.equal(row.state,"reserved");
    assert.equal(row.lease_token,reservation.reservation.leaseToken);
    await assert.rejects(()=>db.query("update insurance_requests set assigned_agent_id=$2 where id=$1",[target,randomUUID()]),e=>e.code==="40001");
    assert.equal((await claim()).status,409);
    if(useDossier){
     const payload={...body,leaseToken:reservation.reservation.leaseToken};
     const readDossier=async(p=payload,token=secret)=>{
      const r=await fetch(baseUrl+"/api/if-auto/local-dossier",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(p),redirect:"error",signal:AbortSignal.timeout(10000)});
      return {status:r.status,body:await r.json(),cache:r.headers.get("cache-control")};
     };
     const before=reads;assert.equal((await readDossier(payload,"0".repeat(64))).status,401);assert.equal(reads,before);
     assert.equal((await readDossier({...payload,leaseToken:randomUUID()})).status,409);
     assert.equal((await readDossier({...payload,requestId:randomUUID()})).status,409);
     assert.equal((await readDossier({...payload,revision:0})).status,409);
     const dossier=await readDossier();
     assert.equal(dossier.status,200);assert.equal(dossier.cache,"private, no-store");
     assert.equal(dossier.body.dossier.passport,"TEST123");assert.equal(dossier.body.dossier.originalNationality,"CG");assert.equal(dossier.body.dossier.startDate,"2027-01-01");
     assert.equal(dossier.body.dossier.address,"TEST QUARTER, TEST STREET, No: 5, Daire: 2");assert.equal(dossier.body.providerMappingVerified,false);assert.equal(dossier.body.canPurchase,false);
     assert(!JSON.stringify(dossier.body).includes("PRIVATE_TEST_MARKER"));
     await db.exec("update districts set province_id=7 where id=2");assert.equal((await readDossier()).status,503);
     await db.exec("update districts set province_id=1 where id=2");
     const partnerTarget=await seed({source:"partner"});
     const partnerPreview=(await peek()).body;
     assert.equal(partnerPreview.candidate.requestId,partnerTarget);
     const partnerBody={...partnerPreview.candidate,revision:partnerPreview.revision};
     const partnerClaim=await claim(partnerBody);
     assert.equal(partnerClaim.status,200);
     const partnerPayload={...partnerBody,leaseToken:partnerClaim.body.reservation.leaseToken};
     const partnerDossier=await readDossier(partnerPayload);
     assert.equal(partnerDossier.status,200);assert.equal(partnerDossier.body.dossier.passport,"TEST123");assert.equal(partnerDossier.body.dossier.kimlik,"");assert.equal(partnerDossier.body.dossier.hasKimlik,true);assert.equal(partnerDossier.body.dossier.startDate,"2025-01-01");assert.equal(partnerDossier.body.dossier.durationYears,2);
     if(useFlow){
      const one=await simulateReservedDossierQuote(dossier.body,{scenario:"new"});
      const two=await simulateReservedDossierQuote(partnerDossier.body,{scenario:"existing"});
      assert.equal(one.status,"synthetic_quote_candidate");assert.equal(one.candidate.cents,41400);
      assert.equal(two.status,"synthetic_quote_candidate");assert.equal(two.candidate.cents,82800);
      assert.equal(two.identityFieldsPreserved,true);
      assert.equal(one.addressAndPeriodWritten,true);assert.equal(two.addressAndPeriodWritten,true);
      assert.equal((await simulateReservedDossierQuote(dossier.body,{fault:"unresolved_lookup"})).status,"blocked");
      assert.equal((await simulateReservedDossierQuote(partnerDossier.body,{balanceCents:100})).status,"blocked");
      console.log(JSON.stringify({environment:"local_nextjs_pglite_synthetic_provider",status:"payment_status_to_quote_simulation_verified",directOneYear:true,partnerTwoYears:true,newAndExisting:true,unresolvedLookupBlocked:true,insufficientCreditBlocked:true,simulatedOneYearCents:one.candidate.cents,simulatedTwoYearCents:two.candidate.cents,realPaymentConfirmationInvoked:false,providerContacted:false,purchasePerformed:false,financialInputsVerified:false,realCustomerDataUsed:false},null,2));
     }
     await db.query("select public.set_if_auto_enabled($1,false,1)",[id]);
     assert.equal((await readDossier()).status,409);
     assert.equal((await readDossier(partnerPayload)).status,409);
     await db.query("select public.set_if_auto_enabled($1,true,2)",[id]);
     if(useFlow){
      await seed();
      const autonomous=await runLocalQuoteJob({baseUrl,secret,scenario:"new"});
      assert.equal(autonomous.status,"synthetic_quote_ready");assert.equal(autonomous.candidate.cents,41400);assert.equal(autonomous.reservationRetained,true);assert.equal(autonomous.providerContacted,false);
      const idle=await runLocalQuoteJob({baseUrl,secret});
      assert.equal(idle.status,"idle");assert.equal(idle.reason,"queue_empty");
      console.log(JSON.stringify({status:"autonomous_local_worker_verified",actualNextHttp:true,reservationExclusive:true,quoteSimulated:true,providerContacted:false,realCustomerDataUsed:false},null,2));
     }
     console.log(JSON.stringify({environment:"local_nextjs_pglite",status:"local_dossier_payload_verified",directAndPartner:true,immutableSnapshotUsed:true,leaseProofRequired:true,originalNationalityPreserved:true,passportPreferred:true,kimlikExpiryUsed:true,geographyMismatchBlocked:true,disabledGateBlocked:true,unnecessaryFieldsExcluded:true,providerMappingVerified:false,purchasePerformed:false,realCustomerDataUsed:false},null,2));
    }
    const next=await seed();
    const nextCandidate=(await peek()).body;
    assert.equal(nextCandidate.candidate.requestId,next);
    await db.query("select public.set_if_auto_enabled($1,false,$2)",[id,useDossier?3:1]);
    assert.equal((await claim({...nextCandidate.candidate,revision:nextCandidate.revision})).status,409);
    assert.equal((await db.query("select count(*)::int n from if_auto_jobs where state='reserved'")).rows[0].n,useFlow?3:useDossier?2:1);
    console.log(JSON.stringify({environment:"local_nextjs_pglite",status:"exclusive_local_reservation_verified",duplicateClaimBlocked:true,wrongCredentialRejected:true,staleRevisionRejected:true,wrongJobRejected:true,humanMutationBlocked:true,disabledGateRejected:true,realCustomerDataUsed:false,purchasePerformed:false,uploaded:false},null,2));
   }
   await db.exec("update if_auto_settings set worker_ready=false where agent_code='if_auto'");
   assert.equal((await peek()).body.reason,"gate_closed");
   assert.equal(denied,0);
   console.log(JSON.stringify({environment:"local_nextjs_pglite",status:"queue_preview_verified",unpaidExcluded:true,assignedExcluded:true,staleRevisionExcluded:true,cancelledExcluded:true,directAndPartnerEligible:true,humanAssignmentRespected:true,emptyQueueHandled:true,closedGateRespected:true,jobReserved:useClaim,realSupabaseConnected:false,realCustomerDataUsed:false},null,2));
  }
  fixtureBroken=true;
  assert.equal((await probeWorkerStatus({baseUrl,secret,allowLoopback:true})).reason,"http_503");
  assert.equal(denied,0);
  console.log(JSON.stringify({environment:"local_nextjs_pglite",status:"database_status_read_verified",initialEnabled:false,updatedEnabled:true,initialRevision:0,updatedRevision:1,workerReady:false,canClaim:false,canPurchase:false,canUpload:false,invalidCredentialRejected:true,mutationMethodRejected:true,databaseFailureBlocked:true,realSupabaseConnected:false,realCustomerDataUsed:false},null,2));
 }else{
 console.log(JSON.stringify({environment:"local_nextjs_route",...result,invalidCredentialRejected:true,mutationMethodRejected:true,realDatabaseConnected:false,realCustomerDataUsed:false},null,2));
 }
}catch{
 // Do not print raw Next.js output or credentials. Fixed diagnostics only.
 console.error(JSON.stringify({status:"blocked",reason:spawnFailed?"next_start_failed":exited?"next_exited":/lock|another instance/i.test(output)?"next_dev_already_running":"next_route_test_failed",realDatabaseConnected:false},null,2));
 process.exitCode=1;
}finally{
 if(!exited&&!spawnFailed){
  if(process.platform==="win32"&&child.pid){
   const killer=spawn("taskkill",["/PID",String(child.pid),"/T","/F"],{stdio:"ignore",windowsHide:true});
   await new Promise(resolve=>{killer.once("exit",resolve);killer.once("error",resolve);});
  }else child.kill("SIGTERM");
 }
 child.stdout.destroy();child.stderr.destroy();
 if(fixture)await new Promise(resolve=>fixture.close(resolve));
 await db?.close();
}
