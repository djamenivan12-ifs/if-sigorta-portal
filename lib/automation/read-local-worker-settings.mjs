import "server-only";
import {createClient} from "@supabase/supabase-js";

// Only an isolated loopback test API is permitted. Never use the application's
// normal Supabase URL/key or accept a URL from a request.
function localTestClient(){
 const url=new URL(process.env.IF_AUTO_TEST_DB_URL??"");
 const key=process.env.IF_AUTO_TEST_DB_KEY;
 if(url.protocol!=="http:"||url.hostname!=="127.0.0.1"||!url.port||url.pathname!=="/"||url.search||url.hash||url.username||url.password||!key)throw Error("test_database_unavailable");
 return createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000)})}});
}
export async function readLocalWorkerSettings(){
 const db=localTestClient();
 const {data,error}=await db.from("if_auto_settings").select("enabled,worker_ready,revision").eq("agent_code","if_auto").single();
 if(error||!data||typeof data.enabled!=="boolean"||typeof data.worker_ready!=="boolean"||!Number.isSafeInteger(data.revision)||data.revision<0)throw Error("test_settings_unavailable");
 return {enabled:data.enabled,workerReady:data.worker_ready,revision:data.revision};
}

export async function readLocalQueueCandidate(){
 const before=await readLocalWorkerSettings();
 if(!before.enabled||!before.workerReady)return {revision:before.revision,candidate:null,reason:"gate_closed"};
 const db=localTestClient();
 const {data,error}=await db.from("if_auto_jobs")
  .select("id,request_id,insurance_requests!inner(status,assigned_agent_id,source,payments!inner(status))")
  .eq("agent_code","if_auto").eq("state","queued").eq("setting_revision",before.revision)
  .eq("insurance_requests.status","payment_confirmed").is("insurance_requests.assigned_agent_id",null)
  .in("insurance_requests.source",["direct","partner"]).eq("insurance_requests.payments.status","confirmed")
  .order("created_at",{ascending:true}).order("id",{ascending:true}).limit(1);
 if(error||!Array.isArray(data)||data.length>1)throw Error("queue_unavailable");
 const after=await readLocalWorkerSettings();
 if(!after.enabled||!after.workerReady||after.revision!==before.revision)return {revision:after.revision,candidate:null,reason:"gate_changed"};
 if(!data.length)return {revision:before.revision,candidate:null,reason:"queue_empty"};
 const row=data[0],d=row.insurance_requests;
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
 if(!uuid(row.id)||!uuid(row.request_id)||d?.status!=="payment_confirmed"||d.assigned_agent_id!==null||!["direct","partner"].includes(d.source)||!Array.isArray(d.payments)||!d.payments.length||d.payments.some(p=>p.status!=="confirmed"))throw Error("queue_shape_invalid");
 return {revision:before.revision,candidate:{jobId:row.id,requestId:row.request_id},reason:"candidate_visible"};
}

export async function reserveLocalQueueCandidate(expected){
 // Re-check the preview and revision; the existing database RPC takes locks
 // and verifies the current payment, assignment, readiness and job revision.
 const current=await readLocalQueueCandidate();
 if(current.reason!=="candidate_visible"||current.revision!==expected.revision||current.candidate.jobId!==expected.jobId||current.candidate.requestId!==expected.requestId)return null;
 const db=localTestClient();
 const {data,error}=await db.rpc("reserve_if_auto_job",{p_request_id:expected.requestId});
 if(error)throw Error("claim_outcome_uncertain");
 if(data===null)return null;
 if(data?.jobId!==expected.jobId||data?.requestId!==expected.requestId||data.agentCode!=="if_auto"||typeof data.leaseToken!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(data.leaseToken))throw Error("claim_outcome_uncertain");
 return {jobId:data.jobId,requestId:data.requestId,leaseToken:data.leaseToken,agentCode:"if_auto"};
}
