// Synthetic-only isolated job bridge, no real queue or client data.
import {createClient} from "npm:@supabase/supabase-js@2.112.1";
const project="https://zgqbjbrsagsbliemytqo.supabase.co";
const reply=(status:number,data:Record<string,unknown>)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const tokenPattern=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
async function readBody(req:Request){
 if(!req.body)throw Error("body");
 const reader=req.body.getReader();const bytes=new Uint8Array(512);let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(n+value.length>bytes.length){await reader.cancel();throw Error("size");}bytes.set(value,n);n+=value.length;}}finally{reader.releaseLock();}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,n)));
}
Deno.serve(async req=>{
 const secret=Deno.env.get("IF_AUTO_SYNTHETIC_JOB_TOKEN");
 if(Deno.env.get("SUPABASE_URL")!==project||!secret||!tokenPattern.test(secret)||secret===Deno.env.get("IF_AUTO_STAGING_STATUS_TOKEN"))return reply(503,{error:"unavailable"});
 const provided=req.headers.get("authorization")??"";
 if(!/^Bearer [a-f0-9]{64}$/.test(provided))return reply(401,{error:"unauthorized"});
 let diff=0;for(let i=0;i<64;i++)diff|=provided.charCodeAt(i+7)^secret.charCodeAt(i);
 if(diff)return reply(401,{error:"unauthorized"});
 if(req.method!=="POST"||new URL(req.url).search)return reply(400,{error:"invalid_request"});
 try{
  const d=await readBody(req);if(!d||typeof d!=="object"||Array.isArray(d))return reply(400,{error:"invalid_request"});
  const claim=d.action==="claim";
  if(claim?Object.keys(d).length!==1:!["passed","failed"].includes(d.action)||Object.keys(d).length!==3||typeof d.lease!=="string"||!uuid.test(d.lease)||!Number.isSafeInteger(d.revision)||d.revision<0)return reply(400,{error:"invalid_request"});
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!key)return reply(503,{error:"unavailable"});
  const db=createClient(project,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data,error}=await db.rpc("if_auto_hosted_rehearsal_step",{p_action:d.action,p_lease:claim?null:d.lease,p_revision:claim?null:d.revision});
  if(error||!data||!["claimed","idle","passed","failed","blocked"].includes(data.status))return reply(503,{error:"unavailable"});
  if(data.status==="claimed"){
   if(!claim||!uuid.test(data.lease??"")||!Number.isSafeInteger(data.revision)||data.revision<0)return reply(503,{error:"unavailable"});
   return reply(200,{status:"claimed",lease:data.lease,revision:data.revision,syntheticOnly:true});
  }
  return reply(data.status==="blocked"?409:200,{status:data.status,syntheticOnly:true});
 }catch{return reply(503,{error:"unavailable"});}
});
