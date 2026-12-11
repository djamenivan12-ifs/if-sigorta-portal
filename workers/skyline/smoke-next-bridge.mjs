import {randomBytes} from "node:crypto";
import {createServer} from "node:net";
import {createServer as createHttpServer} from "node:http";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import assert from "node:assert/strict";
import {probeWorkerStatus} from "./worker-status-client.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const port=await new Promise((resolve,reject)=>{
 const s=createServer();
 s.once("error",reject);
 s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(err=>err?reject(err):resolve(p));});
});
const secret=randomBytes(32).toString("hex");
const useDb=process.argv.includes("--database");
let fixture,db,dbUrl="",dbKey="",reads=0,denied=0,fixtureBroken=false;
if(useDb){
 db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,raw_app_meta_data jsonb);");
  await db.exec(await readFile(new URL("../../supabase/migrations/20261211130000_if_auto_control.sql",import.meta.url),"utf8"));
  // This is the exact readiness column used by the queue migration.
  await db.exec("alter table public.if_auto_settings add column worker_ready boolean not null default false");
  dbKey=randomBytes(32).toString("hex");
  fixture=createHttpServer(async(req,res)=>{
   const u=new URL(req.url,"http://127.0.0.1");
   res.setHeader("Content-Type","application/json");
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

// Override any inherited or dotenv production settings with empty values.
// The route itself imports no database or external integrations.
const env={...process.env,IF_AUTO_LOCAL_BRIDGE:"1",IF_AUTO_WORKER_SECRET:secret,NEXT_TELEMETRY_DISABLED:"1",
 IF_AUTO_LOCAL_BRIDGE_DB:useDb?"1":"0",IF_AUTO_TEST_DB_URL:dbUrl,IF_AUTO_TEST_DB_KEY:dbKey,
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
