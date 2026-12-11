import {createClient} from "npm:@supabase/supabase-js@2.112.1";
const PROJECT="https://ozsvvvuoxberghwhcect.supabase.co";
Deno.serve(async(req)=>{
 if(req.method!=="POST")return new Response(null,{status:405});
 if(Deno.env.get("SUPABASE_URL")!==PROJECT)return new Response(null,{status:503});
 let token;try{token=(await req.json()).token;}catch{return new Response(null,{status:400});}
 if(typeof token!=="string"||!/^[0-9a-f-]{72}$/.test(token))return new Response(null,{status:401});
 const db=createClient(PROJECT,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await db.rpc("if_document_copy_auth",{p_token:token});if(auth.error||auth.data!==true)return new Response(null,{status:401});
 const stats={claimed:0,removed:0,blocked:0,bytes:0,errors:0};
 try{
  const {data,error}=await db.rpc("if_document_copy_claim");if(error)throw Error("claim");
  const rows=data??[];stats.claimed=rows.length;
  const bucket=db.storage.from("insurance-documents");
  for(const c of rows){
   let removed=false;
   try{
    if(!c.source_path.startsWith("pending/")||!c.target_path.startsWith(c.request_id+"/")||c.bytes<1||c.bytes>10000000)throw Error("scope");
    const a=await bucket.download(c.source_path);if(a.error||!a.data||a.data.size!==c.bytes)throw Error("source");
    const b=await bucket.download(c.target_path);if(b.error||!b.data||b.data.size!==c.bytes)throw Error("target");
    const aa=new Uint8Array(await a.data.arrayBuffer()),bb=new Uint8Array(await b.data.arrayBuffer());
    if(aa.length!==bb.length||!aa.every((v,i)=>v===bb[i]))throw Error("mismatch");
    const check=await db.rpc("if_document_copy_check",{p_source:c.source_path,p_target:c.target_path,p_request:c.request_id,p_bytes:c.bytes});
    if(check.error||check.data!==true)throw Error("recheck");
    const del=await bucket.remove([c.source_path]);if(del.error)throw Error("remove");
    removed=true;
   }catch{stats.errors++;}
   const end=await db.rpc("if_document_copy_finish",{p_source:c.source_path,p_request:c.request_id,p_bytes:c.bytes,p_removed:removed});
   if(end.error||end.data!==true){stats.errors++;continue;}
   if(removed){stats.removed++;stats.bytes+=c.bytes;}else stats.blocked++;
  }
 }catch{stats.errors++;}
 await db.rpc("if_document_copy_result",{p_token:token,p_result:stats});
 return Response.json(stats,{headers:{"Cache-Control":"no-store"}});
});