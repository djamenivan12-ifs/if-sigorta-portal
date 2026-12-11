// Test-only staging endpoint. Never use for live policies or a production project.
import {createRemoteJWKSet,jwtVerify} from "npm:jose@6.3.1";
import {createClient} from "npm:@supabase/supabase-js@2.112.1";
const project="https://zgqbjbrsagsbliemytqo.supabase.co";
const issuer="https://token.actions.githubusercontent.com";
const audience="if-auto-staging-storage-smoke";
const workflow="djamenivan12-ifs/if-sigorta-portal/.github/workflows/if-auto-staging-storage.yml@refs/heads/feature/if-auto";
const keys=createRemoteJWKSet(new URL(issuer+"/.well-known/jwks"),{timeoutDuration:5000});
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
function fixturePdf(){
 const content="BT /F1 12 Tf 30 100 Td (IF AUTO SYNTHETIC STORAGE TEST ONLY) Tj ET\n";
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
 const prefix="if-auto-synthetic/"+crypto.randomUUID();
 const source=prefix+"/source.pdf",target=prefix+"/copy.pdf";
 const bucket=db.storage.from("insurance-documents");
 let passed=false,cleaned=false;
 try{
  const bytes=fixturePdf(),expectedHash=await hash(bytes);
  const up=await bucket.upload(source,bytes,{contentType:"application/pdf",upsert:false});
  if(up.error)throw Error("upload");
  const cp=await bucket.copy(source,target);
  if(cp.error)throw Error("copy");
  for(const path of [source,target]){
   const d=await bucket.download(path);
   if(d.error||!d.data||await hash(new Uint8Array(await d.data.arrayBuffer()))!==expectedHash)throw Error("integrity");
  }
  const publicResponse=await fetch(project+"/storage/v1/object/public/insurance-documents/"+target,{redirect:"error",signal:AbortSignal.timeout(5000)});
  if(![400,401,403,404].includes(publicResponse.status))throw Error("privacy");
  await publicResponse.body?.cancel();
  passed=true;
 }catch{/* Never return internal errors, paths, tokens or credentials. */}
 finally{
  const rm=await bucket.remove([source,target]);
  if(!rm.error){
   const list=await bucket.list(prefix,{limit:10});
   cleaned=!list.error&&Array.isArray(list.data)&&list.data.length===0;
  }
 }
 return passed&&cleaned?reply(200,{status:"staging_storage_verified",authenticatedGitHubWorkflow:true,hostedDatabaseRead:true,automationDisabled:true,uploadVerified:true,copyVerified:true,byteIntegrityVerified:true,anonymousDownloadBlocked:true,temporaryFilesRemoved:true,realCustomerDataUsed:false,providerContacted:false,purchasePerformed:false}):reply(503,{error:"synthetic_storage_probe_failed",temporaryFilesRemoved:cleaned});
});