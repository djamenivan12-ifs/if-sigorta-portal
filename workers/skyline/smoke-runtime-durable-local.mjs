// CI-only local workerd/Miniflare persistence smoke. Never deployed.
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Miniflare} from "miniflare";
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
const options={modules:true,script,compatibilityDate:"2025-09-15",durableObjects:{RUNTIME:{className:"RuntimeFixture",useSQLite:true}},durableObjectsPersist:dir,cf:false};
let mf;
const req=async(p,data)=>{const r=await mf.dispatchFetch("http://fixture.invalid"+p,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});assert.equal(r.status,200);return r.json();};
try{
 mf=new Miniflare(options);
 assert.equal((await req("/inspect")).state,"unused");
 const now=900000,id="fixture-owner";
 const attempts=await Promise.all(Array.from({length:12},(_,i)=>req("/begin",{id:i===0?id:"fixture-"+i,now,slot:1})));
 assert.equal(attempts.filter(x=>x.status==="acquired").length,1);
 const ownerIndex=attempts.findIndex(x=>x.status==="acquired");
 const owner=ownerIndex===0?id:"fixture-"+ownerIndex;
 assert.equal((await req("/inspect")).state,"running");
 await mf.dispose();mf=null;
 mf=new Miniflare(options);
 assert.equal((await req("/inspect")).state,"running");
 assert.equal((await req("/begin",{id:"fixture-late",now:now+900000,slot:2})).reason,"previous_cycle_unresolved");
 const receipt={invocationId:owner,startedAt:now,elapsedMs:2000,status:"passed",syntheticOnly:true,manualReviewRequired:false,browserAttempted:true,browserMs:1000};
 assert.equal((await req("/finish",{id:"fixture-wrong",now:now+2000,receipt})).status,"held");
 assert.equal((await req("/finish",{id:owner,now:now+2000,receipt})).status,"closed");
 await mf.dispose();mf=null;
 mf=new Miniflare(options);
 assert.equal((await req("/inspect")).state,"closed");
 assert.equal((await req("/begin",{id:"fixture-next",now:now+900000,slot:2})).status,"acquired");
 console.log("Local SQLite Durable Object concurrency and persistence verified; no Cloudflare account, browser or external service used.");
}finally{if(mf)await mf.dispose();await rm(dir,{recursive:true,force:true});}
