import {randomBytes} from "node:crypto";
import {createServer} from "node:net";
import {createServer as createHttpServer} from "node:http";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import assert from "node:assert/strict";
const root=fileURLToPath(new URL("../",import.meta.url));
let canaryCalls=0;
const canary=createHttpServer((_req,res)=>{canaryCalls++;res.writeHead(500);res.end("blocked");});
await new Promise((resolve,reject)=>{canary.once("error",reject);canary.listen(0,"127.0.0.1",resolve);});
const port=await new Promise((resolve,reject)=>{const server=createServer();server.once("error",reject);server.listen(0,"127.0.0.1",()=>{const p=server.address().port;server.close(e=>e?reject(e):resolve(p));});});
const secret=randomBytes(32).toString("hex");
const env={...process.env,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",IF_AUTO_LOCAL_BRIDGE:"1",IF_AUTO_LOCAL_BRIDGE_DB:"1",IF_AUTO_LOCAL_BRIDGE_CLAIM:"1",IF_AUTO_LOCAL_BRIDGE_DOSSIER:"1",IF_AUTO_WORKER_SECRET:secret,IF_AUTO_TEST_DB_URL:"http://127.0.0.1:"+canary.address().port,IF_AUTO_TEST_DB_KEY:randomBytes(32).toString("hex"),NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:"+canary.address().port,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture",SUPABASE_SERVICE_ROLE_KEY:"fixture",RESEND_API_KEY:"",WHATSAPP_ACCESS_TOKEN:"",WHATSAPP_PHONE_NUMBER_ID:""};
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{cwd:root,env,stdio:["ignore","ignore","ignore"],windowsHide:true});
let exited=false;child.on("error",()=>{exited=true;});child.on("exit",()=>{exited=true;});
const base="http://127.0.0.1:"+port;
const request=(path,method)=>fetch(base+"/api/if-auto/"+path,{method,headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},...(method==="POST"?{body:"{}"}:{}),redirect:"error",signal:AbortSignal.timeout(5000)});
try{
 let first;
 for(let i=0;i<30&&!exited;i++){try{first=await request("status","GET");break;}catch{await delay(500);}}
 assert.equal(first?.status,503);
 const endpoints=[["status","GET"],["queue","GET"],["local-claim","POST"],["local-dossier","POST"]];
 for(const [path,method] of endpoints){
  const r=await request(path,method);
  assert.equal(r.status,503);assert.equal(r.headers.get("cache-control"),"private, no-store");assert.deepEqual(await r.json(),{error:"unavailable"});
 }
 assert.equal(canaryCalls,0);
 console.log(JSON.stringify({status:"compiled_production_bridge_locked",localRoutesBlocked:4,databaseCalls:0,productionDeploymentPerformed:false},null,2));
}catch{console.error("Compiled release lock verification failed.");process.exitCode=1;}
finally{
 if(!exited){if(process.platform==="win32"&&child.pid){const killer=spawn("taskkill",["/PID",String(child.pid),"/T","/F"],{stdio:"ignore",windowsHide:true});await new Promise(resolve=>{killer.once("error",resolve);killer.once("exit",resolve);});}else child.kill("SIGTERM");}
 await new Promise(resolve=>canary.close(resolve));
}
