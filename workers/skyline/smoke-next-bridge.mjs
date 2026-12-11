import {randomBytes} from "node:crypto";
import {createServer} from "node:net";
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
// Override any inherited or dotenv production settings with empty values.
// The route itself imports no database or external integrations.
const env={...process.env,IF_AUTO_LOCAL_BRIDGE:"1",IF_AUTO_WORKER_SECRET:secret,NEXT_TELEMETRY_DISABLED:"1",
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
 const wrong=await probeWorkerStatus({baseUrl,secret:"0".repeat(64),allowLoopback:true});
 assert.equal(wrong.reason,"http_401");
 const post=await fetch(baseUrl+"/api/if-auto/status",{method:"POST",headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(10000),redirect:"error"});
 assert.equal(post.status,405);
 console.log(JSON.stringify({environment:"local_nextjs_route",...result,invalidCredentialRejected:true,mutationMethodRejected:true,realDatabaseConnected:false,realCustomerDataUsed:false},null,2));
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
}
