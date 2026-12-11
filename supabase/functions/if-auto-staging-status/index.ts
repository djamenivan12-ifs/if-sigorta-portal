// Isolated staging ONLY. Custom dedicated bearer validated before any DB read.
import {createClient} from "npm:@supabase/supabase-js@2.112.1";
import {handleStatus,PROJECT} from "./contract.mjs";
Deno.serve(req=>handleStatus(req,{
 project:Deno.env.get("SUPABASE_URL"),
 secret:Deno.env.get("IF_AUTO_STAGING_STATUS_TOKEN"),
 readStatus:async()=>{
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!key)throw Error("unavailable");
  const db=createClient(PROJECT,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data,error}=await db.from("if_auto_settings").select("enabled,worker_ready,revision").eq("agent_code","if_auto").single();
  if(error)throw Error("unavailable");
  return data;
 }
}));
