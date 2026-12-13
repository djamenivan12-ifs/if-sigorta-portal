// CI-only Wrangler local SQLite persistence smoke. Never deployed.
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {createServer} from "node:net";
import {spawn} from "node:child_process";
import {once} from "node:events";
const dir=await mkdtemp(join(tmpdir(),"if-auto-do-"));
const code=await readFile(new URL("./synthetic-runtime-lock.mjs",import.meta.url),"utf8");
const script=code+`
export class RuntimeFixture {
 constructor(state){this.storage=state.storage;}
 async fetch(request){
  const p=new URL(request.url).pathname;
  if(p==="/inspect")return Response.json(await inspectSyntheticRuntimeLock(this.storage));
  const input=await request.json();
  if(p==="/begin")return Response.json(await beginSyntheticCycle(this.storage,input));
  if(p==="/finish")return Response.json(await finishSyntheticCycle(this.storage,input));
  return new Response("Not found",{status:404});
 }
}
export default {fetch(request,env){
 const stub=env.RUNTIME.get(env.RUNTIME.idFromName("isolated-fixture"));
 return stub.fetch(request);
}};
`;
const config=join(dir,"wrangler.jsonc"),persist=join(dir,"state");
let child=null,port,logs="";
async function launch(){
 const server=createServer();await new Promise((ok,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",ok);});
 port=server.address().port;await new Promise((ok,reject)=>server.close(error=>error?reject(error):ok()));
 logs="";
 child=spawn(resolve("node_modules/.bin/wrangler"),["dev","--config",config,"--local","--ip","127.0.0.1","--port",String(port),"--persist-to",persist],{detached:true,stdio:["ignore","pipe","pipe"],env:{...process.env,WRANGLER_SEND_METRICS:"false",CLOUDFLARE_API_TOKEN:"",CLOUDFLARE_API_KEY:"",CLOUDFLARE_ACCOUNT_ID:"",CI:"true"}});
 for(const stream of [child.stdout,child.stderr])stream.on("data",d=>{logs=(logs+d.toString()).slice(-6000);});
 for(let i=0;i<100;i++){
  if(child.exitCode!==null||child.signalCode!==null)break;
  try{const r=await fetch("http://127.0.0.1:"+port+"/inspect",{signal:AbortSignal.timeout(500)});if(r.ok&&typeof (await r.json()).state==="string")return;}catch{}
  await new Promise(r=>setTimeout(r,250));
 }
 throw Error("local Wrangler did not become ready: "+logs);
}
async function stop(){
 if(!child)return;const p=child;child=null;
 if(p.exitCode!==null||p.signalCode!==null)return;
 const ended=once(p,"exit");
 try{process.kill(-p.pid,"SIGTERM");}catch{}
 let timeout;try{await Promise.race([ended,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error("shutdown timeout")),5000);})]);}catch{try{process.kill(-p.pid,"SIGKILL");}catch{}await ended;}finally{clearTimeout(timeout);}
}
const req=async(p,data)=>{const r=await fetch("http://127.0.0.1:"+port+p,data===undefined?{signal:AbortSignal.timeout(10000)}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(10000)});assert.equal(r.status,200);return r.json();};
try{
 await writeFile(join(dir,"worker.mjs"),script);
 await writeFile(config,JSON.stringify({name:"if-auto-runtime-test-local-only",main:"worker.mjs",compatibility_date:"2025-09-15",workers_dev:false,preview_urls:false,durable_objects:{bindings:[{name:"RUNTIME",class_name:"RuntimeFixture"}]},migrations:[{tag:"local-fixture-v1",new_sqlite_classes:["RuntimeFixture"]}],observability:{enabled:false}}));
 await launch();
 assert.equal((await req("/inspect")).state,"unused");
 const now=900000,id="fixture-owner";
 const attempts=await Promise.all(Array.from({length:12},(_,i)=>req("/begin",{id:i===0?id:"fixture-"+i,now,slot:1})));
 assert.equal(attempts.filter(x=>x.status==="acquired").length,1);
 const ownerIndex=attempts.findIndex(x=>x.status==="acquired");
 const owner=ownerIndex===0?id:"fixture-"+ownerIndex;
 assert.equal((await req("/inspect")).state,"running");
 await stop();await launch();
 assert.equal((await req("/inspect")).state,"running");
 assert.equal((await req("/begin",{id:"fixture-late",now:now+900000,slot:2})).reason,"previous_cycle_unresolved");
 const receipt={invocationId:owner,startedAt:now,elapsedMs:2000,status:"passed",syntheticOnly:true,manualReviewRequired:false,browserAttempted:true,browserMs:1000};
 assert.equal((await req("/finish",{id:"fixture-wrong",now:now+2000,receipt})).status,"held");
 assert.equal((await req("/finish",{id:owner,now:now+2000,receipt})).status,"closed");
 await stop();await launch();
 assert.equal((await req("/inspect")).state,"closed");
 assert.equal((await req("/begin",{id:"fixture-next",now:now+900000,slot:2})).status,"acquired");
 console.log("Local SQLite Durable Object concurrency and persistence verified; no Cloudflare account or browser used.");
}finally{await stop();await rm(dir,{recursive:true,force:true});}
