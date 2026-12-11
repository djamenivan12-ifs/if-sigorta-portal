// Synthetic-only R2 rehearsal. Bind ONLY a dedicated empty test bucket.
const VERSION="r2-smoke-v1";
const payload="IF SIGORTA SYNTHETIC STORAGE TEST v1\nNO CLIENT DATA\n";
const json=(body,status=200)=>Response.json({...body,version:VERSION},{status,headers:{"Cache-Control":"no-store"}});
export async function handle(request,env,uuid=()=>crypto.randomUUID()){
 if(typeof env.TEST_TOKEN!=="string"||env.TEST_TOKEN.length<24||request.headers.get("Authorization")!=="Bearer "+env.TEST_TOKEN)return json({error:"unauthorized"},401);
 const url=new URL(request.url);
 if(url.search)return json({error:"unexpected_query"},400);
 if(request.method==="GET"&&url.pathname==="/version")return json({status:"ready",syntheticOnly:true});
 if(request.method!=="POST"||url.pathname!=="/r2-smoke")return json({error:"not_found"},404);
 if(!env.R2_TEST||env.R2_TEST_MODE!=="synthetic-only")return json({error:"test_bucket_not_configured"},503);
 const id=uuid();if(!/^[a-f0-9-]{36}$/.test(id))return json({error:"invalid_test_id"},500);
 const key="if-storage-smoke/"+id+".txt";
 const bucket=env.R2_TEST;
 let created=false,verified=false,deleted=false;
 try{
  const bytes=new TextEncoder().encode(payload);
  const existing=await bucket.head(key);
  if(existing!==null)return json({error:"test_key_collision"},409);
  const result=await bucket.put(key,bytes,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"text/plain",cacheControl:"no-store"}});
  if(!result)return json({error:"test_key_collision"},409);
  created=true;
  const got=await bucket.get(key);
  if(!got||got.size!==bytes.length)throw Error("invalid_size");
  const returned=new Uint8Array(await got.arrayBuffer());
  verified=returned.length===bytes.length&&returned.every((v,i)=>v===bytes[i]);
 }catch{}
 finally{
  if(created){try{await bucket.delete(key);deleted=(await bucket.head(key))===null;}catch{}}
 }
 if(!verified||!deleted)return json({error:"r2_test_failed",bytesVerified:verified,cleanupVerified:deleted},502);
 return json({status:"passed",syntheticOnly:true,bytesVerified:true,cleanupVerified:true,productionTouched:false});
}
export default {fetch:(req,env)=>handle(req,env)};
