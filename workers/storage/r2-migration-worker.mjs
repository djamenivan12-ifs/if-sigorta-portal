// Synthetic-only R2 rehearsal. Bind ONLY a dedicated empty test bucket.
const VERSION="r2-migration-v1";
const payload="IF SIGORTA SYNTHETIC STORAGE TEST v1\nNO CLIENT DATA\n";
const json=(body,status=200)=>Response.json({...body,version:VERSION},{status,headers:{"Cache-Control":"no-store"}});
// Copy-only primitive. No source removal or locator mutation.
const MAX_COPY_BYTES=10*1024*1024;
function validBytes(value){return value instanceof Uint8Array&&value.byteLength>0&&value.byteLength<=MAX_COPY_BYTES;}
function equalBytes(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
async function verifiedCopy({bucket,key,sourceBytes,sha256}){
 if(!validBytes(sourceBytes)||typeof key!=="string"||!key.startsWith("if-storage-migration-smoke/"))return {status:"blocked",reason:"invalid_fixture"};
 const digest=await sha256(sourceBytes);
 async function verify(){
  const existing=await bucket.get(key);
  if(!existing||existing.size!==sourceBytes.length)return false;
  const bytes=new Uint8Array(await existing.arrayBuffer());
  return validBytes(bytes)&&equalBytes(sourceBytes,bytes)&&(await sha256(bytes))===digest;
 }
 if(await bucket.head(key)!==null){
  return await verify()?{status:"already_verified",created:false}:{status:"blocked",reason:"destination_conflict",created:false};
 }
 const saved=await bucket.put(key,sourceBytes,{onlyIf:{etagDoesNotMatch:"*"},sha256:digest,httpMetadata:{contentType:"application/octet-stream",cacheControl:"no-store"}});
 if(!saved)return {status:"blocked",reason:"destination_conflict",created:false};
 try{return await verify()?{status:"copied",created:true}:{status:"blocked",reason:"verification_failed",created:true};}catch{return {status:"blocked",reason:"verification_failed",created:true};}
}
async function digestHex(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");}
async function migrationSmoke(env,uuid,sha256){
 if(!env.R2_TEST||env.R2_TEST_MODE!=="synthetic-only")return json({error:"test_bucket_not_configured"},503);
 const id=uuid();if(!/^[a-f0-9-]{36}$/.test(id))return json({error:"invalid_test_id"},500);
 const bucket=env.R2_TEST,created=[];
 const first=new TextEncoder().encode("SYNTHETIC DOCUMENT A - IF SIGORTA\n");
 const second=new TextEncoder().encode("SYNTHETIC DOCUMENT B - IF SIGORTA\n");
 const keyA="if-storage-migration-smoke/"+id+"/a.bin",keyB="if-storage-migration-smoke/"+id+"/b.bin";
 let copiesVerified=false,retryVerified=false,conflictBlocked=false,sourcePreserved=false,cleanupVerified=false;
 try{
  if(await bucket.head(keyA)!==null||await bucket.head(keyB)!==null)throw Error("collision");
  const before=[await sha256(first),await sha256(second)];
  const a=await verifiedCopy({bucket,key:keyA,sourceBytes:first,sha256});if(a.created)created.push(keyA);
  const b=await verifiedCopy({bucket,key:keyB,sourceBytes:second,sha256});if(b.created)created.push(keyB);
  copiesVerified=a.status==="copied"&&b.status==="copied";
  if(!copiesVerified)throw Error("copy_failed");
  const retry=await verifiedCopy({bucket,key:keyA,sourceBytes:first,sha256});
  retryVerified=retry.status==="already_verified"&&retry.created===false;
  const conflict=await verifiedCopy({bucket,key:keyA,sourceBytes:second,sha256});
  conflictBlocked=conflict.status==="blocked"&&conflict.reason==="destination_conflict"&&(await verifiedCopy({bucket,key:keyA,sourceBytes:first,sha256})).status==="already_verified";
  sourcePreserved=(await sha256(first))===before[0]&&(await sha256(second))===before[1];
 }catch{}
 finally{
  try{for(const key of created)await bucket.delete(key);cleanupVerified=created.length===2&&(await bucket.head(keyA))===null&&(await bucket.head(keyB))===null;}catch{}
 }
 const result={syntheticOnly:true,copiesVerified,retryVerified,conflictBlocked,sourcePreserved,cleanupVerified,productionTouched:false};
 return copiesVerified&&retryVerified&&conflictBlocked&&sourcePreserved&&cleanupVerified?json({status:"passed",...result}):json({error:"migration_test_failed",...result},502);
}

export async function handle(request,env,uuid=()=>crypto.randomUUID(),sha256=digestHex){
 if(typeof env.TEST_TOKEN!=="string"||env.TEST_TOKEN.length<24||request.headers.get("Authorization")!=="Bearer "+env.TEST_TOKEN)return json({error:"unauthorized"},401);
 const url=new URL(request.url);
 if(url.search)return json({error:"unexpected_query"},400);
 if(request.method==="GET"&&url.pathname==="/version")return json({status:"ready",syntheticOnly:true});
 if(request.method==="POST"&&url.pathname==="/migration-smoke")return migrationSmoke(env,uuid,sha256);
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
