// Test-only staging endpoint. Never use for live policies or a production project.
import {createRemoteJWKSet,jwtVerify} from "npm:jose@6.3.1";
import {createClient} from "npm:@supabase/supabase-js@2.112.1";
const project="https://zgqbjbrsagsbliemytqo.supabase.co";
const issuer="https://token.actions.githubusercontent.com";
const audience="if-auto-staging-storage-smoke";
const workflow="djamenivan12-ifs/if-sigorta-portal/.github/workflows/if-auto-staging-storage.yml@refs/heads/feature/if-auto";
const keys=createRemoteJWKSet(new URL(issuer+"/.well-known/jwks"),{timeoutDuration:5000});
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
function fixturePdf(year:number){
 const start=2026+year,end=start+1;
 const lines=["IF AUTO SYNTHETIC TEST ONLY","POLICY NUMBER: TEST-SHARED","INSURED NAME: SYNTHETIC TEST","DOCUMENT ID: TEST0001","START DATE: "+start+"-01-01","END DATE: "+end+"-01-01","ORIGINAL NATIONALITY: CM"];
 const content="BT /F1 10 Tf 30 170 Td 16 TL "+lines.map((line,i)=>(i?"T* ":"")+"("+line+") Tj").join(" ")+" ET\n";
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+content.length+" >>\nstream\n"+content+"endstream"];
 let body="%PDF-1.4\n";
 const offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(body.length);body+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}
 const xref=body.length;
 body+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(x=>String(x).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
 return new TextEncoder().encode(body);
}
const hash=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(x=>x.toString(16).padStart(2,"0")).join("");
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 if(Deno.env.get("SUPABASE_URL")!==project)return reply(503,{error:"wrong_environment"});
 const auth=req.headers.get("Authorization")??"";
 if(!auth.startsWith("Bearer ")||auth.length>16384)return reply(401,{error:"unauthorized"});
 let runId:string,runAttempt:string;
 try{
  const {payload}=await jwtVerify(auth.slice(7),keys,{issuer,audience,algorithms:["RS256"],maxTokenAge:"5m",requiredClaims:["exp","iat","nbf","sub"]});
  if(payload.repository!=="djamenivan12-ifs/if-sigorta-portal"||payload.repository_id!=="1344910843"||payload.repository_owner_id!=="313534038"||payload.ref!=="refs/heads/feature/if-auto"||payload.workflow_ref!==workflow||payload.event_name!=="push"||payload.runner_environment!=="github-hosted")throw Error("forbidden");
  if(typeof payload.run_id!=="string"||!/^[0-9]{1,25}$/.test(payload.run_id)||typeof payload.run_attempt!=="string"||!/^[0-9]{1,10}$/.test(payload.run_attempt))throw Error("invalid_run");
  runId=payload.run_id;runAttempt=payload.run_attempt;
 }catch{return reply(401,{error:"unauthorized"});}
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!key)return reply(503,{error:"unavailable"});
 const db=createClient(project,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {data:settings,error:settingsError}=await db.from("if_auto_settings").select("enabled,worker_ready,revision").eq("agent_code","if_auto").single();
 if(settingsError||settings?.enabled!==false||settings.worker_ready!==false)return reply(503,{error:"gate_not_closed"});
 const {error:claimError}=await db.from("if_auto_staging_probe_runs").insert({run_id:runId,run_attempt:runAttempt});
 if(claimError)return reply(409,{error:"probe_unavailable_or_used"});
 const requestId=crypto.randomUUID();
 const files=[1,2].map(year=>({year,source:"pending/if-auto/"+requestId+"/"+year+".pdf",target:requestId+"/insurance_policy/year_"+year+"/"+year+".pdf",bytes:fixturePdf(year)}));
 const bucket=db.storage.from("insurance-documents");
 const actors:string[]=[];
 let phase="create_fixture_actors",passed=false,cleaned=false,actorsCleaned=false;
 try{
  for(const role of ["admin","agent"]){
   const {data,error}=await db.auth.admin.createUser({email:"if-auto-"+role+"-"+requestId+"@example.com",password:crypto.randomUUID()+crypto.randomUUID().slice(0,16)+"Aa!1",email_confirm:true,app_metadata:{role,if_auto_test_run:requestId,...(role==="agent"?{automation_agent:"if_auto"}:{})}});
   if(error||!data.user?.id)throw Error("actor_creation");
   actors.push(data.user.id);
  }
  phase="storage";
  const hashes=new Set<string>();
  for(const file of files){
   const expectedHash=await hash(file.bytes);
   hashes.add(expectedHash);
   const up=await bucket.upload(file.source,file.bytes,{contentType:"application/pdf",upsert:false});
   if(up.error)throw Error("upload");
   const cp=await bucket.copy(file.source,file.target);
   if(cp.error)throw Error("copy");
   for(const path of [file.source,file.target]){
    const d=await bucket.download(path);
    if(d.error||!d.data||await hash(new Uint8Array(await d.data.arrayBuffer()))!==expectedHash)throw Error("integrity");
   }
   const publicResponse=await fetch(project+"/storage/v1/object/public/insurance-documents/"+file.target,{redirect:"error",signal:AbortSignal.timeout(5000)});
   if(![400,401,403,404].includes(publicResponse.status))throw Error("privacy");
   await publicResponse.body?.cancel();
  }
  if(hashes.size!==2)throw Error("annual_files_not_distinct");
  phase="transaction";
  const {data,error}=await db.rpc("if_auto_staging_integrated_probe",{p_request:requestId,p_admin:actors[0],p_actor:actors[1],p_sizes:files.map(f=>f.bytes.length)});
  if(error||data?.status!=="hosted_synthetic_completion_verified")throw Error("transaction");
  for(const key of ["actualStorageMetadataVerified","twoPolicies","exclusiveReservation","wrongDebitRejected","accountingFreezeVerified","incompleteCompletionRejected","idempotentCompletion","uniqueOutbox","rolledBack","automationDisabled"]){
   if(data[key]!==true)throw Error("transaction_invariant");
  }
  passed=true;
 }catch{/* Do not return internal errors, paths, actors, tokens or credentials. */}
 finally{
  const rm=await bucket.remove(files.flatMap(f=>[f.source,f.target]));
  if(!rm.error){
   const [pending,final]=await Promise.all([bucket.list("pending/if-auto/"+requestId,{limit:10}),bucket.list(requestId,{limit:10})]);
   cleaned=!pending.error&&!final.error&&Array.isArray(pending.data)&&pending.data.length===0&&Array.isArray(final.data)&&final.data.length===0;
  }
  const results=await Promise.allSettled(actors.map(id=>db.auth.admin.deleteUser(id)));
  actorsCleaned=results.every(r=>r.status==="fulfilled"&&!r.value.error);
 }
 return passed&&cleaned&&actorsCleaned?reply(200,{status:"staging_storage_verified",authenticatedGitHubWorkflow:true,hostedDatabaseRead:true,automationDisabled:true,uploadVerified:true,copyVerified:true,byteIntegrityVerified:true,anonymousDownloadBlocked:true,temporaryFilesRemoved:true,temporaryActorsRemoved:true,hostedTransactionalCompletionVerified:true,accountingFreezeVerified:true,twoDistinctAnnualFiles:true,missingPreparationRejected:true,uniqueOutboxVerified:true,transactionRolledBack:true,realCustomerDataUsed:false,providerContacted:false,purchasePerformed:false}):reply(503,{error:"synthetic_storage_probe_failed",phase,temporaryFilesRemoved:cleaned,temporaryActorsRemoved:actorsCleaned});
});