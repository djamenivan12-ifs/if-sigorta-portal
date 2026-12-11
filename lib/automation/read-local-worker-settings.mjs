import "server-only";
import {createClient} from "@supabase/supabase-js";

// Only an isolated loopback test API is permitted. Never use the application's
// normal Supabase URL/key or accept a URL from a request.
export async function readLocalWorkerSettings(){
 const url=new URL(process.env.IF_AUTO_TEST_DB_URL??"");
 const key=process.env.IF_AUTO_TEST_DB_KEY;
 if(url.protocol!=="http:"||url.hostname!=="127.0.0.1"||!url.port||url.pathname!=="/"||url.search||url.hash||url.username||url.password||!key)throw Error("test_database_unavailable");
 const db=createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000)})}});
 const {data,error}=await db.from("if_auto_settings").select("enabled,worker_ready,revision").eq("agent_code","if_auto").single();
 if(error||!data||typeof data.enabled!=="boolean"||typeof data.worker_ready!=="boolean"||!Number.isSafeInteger(data.revision)||data.revision<0)throw Error("test_settings_unavailable");
 return {enabled:data.enabled,workerReady:data.worker_ready,revision:data.revision};
}
