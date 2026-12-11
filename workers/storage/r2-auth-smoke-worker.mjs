// Synthetic-only R2 rehearsal. Bind ONLY a dedicated empty test bucket.
const VERSION="r2-auth-smoke-v1";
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

// Staging-only exact source path and exact fixture bytes. No arbitrary URL or client data.
const STAGING_ORIGIN="https://zgqbjbrsagsbliemytqo.supabase.co";
const FIXTURE_PATH="/storage/v1/object/sign/insurance-documents/storage-migration-smoke/fixture.png";
const FIXTURE_B64="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2kAAAAASUVORK5CYII=";
async function boundedBytes(stream,max){
 if(!stream)throw Error("missing_body");
 const reader=stream.getReader();let n=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error("oversized");}parts.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let i=0;for(const part of parts){bytes.set(part,i);i+=part.length;}return bytes;
}
function approvedSignedUrl(raw){
 if(typeof raw!=="string"||raw.length>4096)return null;
 try{const u=new URL(raw);const params=[...u.searchParams];if(u.origin!==STAGING_ORIGIN||u.pathname!==FIXTURE_PATH||u.username||u.password||u.hash||params.length!==1||params[0][0]!=="token"||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(params[0][1]))return null;return u.href;}catch{return null;}
}
async function stagingCopySmoke(request,env,uuid,sha256,fetcher){
 if(!env.R2_TEST||env.R2_TEST_MODE!=="synthetic-only")return json({error:"test_bucket_not_configured"},503);
 let signed;
 try{const data=JSON.parse(new TextDecoder().decode(await boundedBytes(request.body,5000)));if(!data||Object.keys(data).length!==1)throw Error();signed=approvedSignedUrl(data.signedUrl);}catch{}
 if(!signed)return json({error:"invalid_staging_fixture_url"},400);
 const expected=Uint8Array.from(atob(FIXTURE_B64),v=>v.charCodeAt(0));
 const id=uuid();if(!/^[a-f0-9-]{36}$/.test(id))return json({error:"invalid_test_id"},500);
 const key="if-storage-migration-smoke/"+id+"/staging-fixture.png",bucket=env.R2_TEST;
 let sourceVerified=false,copied=false,sourcePreserved=false,cleanupVerified=false,created=false;
 let phase="source";
 async function getSource(){
  const response=await fetcher(signed,{method:"GET",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!response.ok||(response.headers.get("content-type")??"").split(";")[0].trim().toLowerCase()!=="image/png"){await response.body?.cancel();throw Error("source_invalid");}
  const bytes=await boundedBytes(response.body,512);
  if(!equalBytes(bytes,expected))throw Error("fixture_mismatch");
  return bytes;
 }
 try{
  const source=await getSource();sourceVerified=true;phase="copy";
  if(await bucket.head(key)!==null)throw Error("collision");
  const result=await verifiedCopy({bucket,key,sourceBytes:source,sha256});created=result.created===true;
  copied=result.status==="copied";if(!copied)throw Error("copy_failed");
  phase="source_recheck";sourcePreserved=equalBytes(await getSource(),source);
 }catch{}
 finally{if(created){try{await bucket.delete(key);cleanupVerified=(await bucket.head(key))===null;}catch{}}}
 const result={syntheticOnly:true,sourceVerified,copied,sourcePreserved,cleanupVerified,productionTouched:false};
 return sourceVerified&&copied&&sourcePreserved&&cleanupVerified?json({status:"passed",...result}):json({error:"staging_copy_failed",phase,...result},502);
}

// Internal server-to-server read grant prototype. Not imported by production.
// A grant is issued ONLY after the application independently authorizes the exact document.
// Never expose the signing key or accept an untrusted object id as an authorization decision.
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const audience="if-sigorta-storage-staging",prefix="if-storage-auth-smoke/";
const keyPattern=/^if-storage-auth-smoke\/[a-f0-9]{32}\.bin$/;
const toHex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
function fromHex(s){if(typeof s!=="string"||!s.length||s.length%2||!/^[a-f0-9]+$/.test(s))throw Error("bad_encoding");return Uint8Array.from(s.match(/../g),v=>parseInt(v,16));}
async function importKey(secret,cryptoProvider){if(!(secret instanceof Uint8Array)||secret.length!==32)throw Error("invalid_key");return cryptoProvider.subtle.importKey("raw",secret,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);}
async function issueReadGrant({authorizedObjectKey,secret,now=Math.floor(Date.now()/1000),ttl=60,cryptoProvider=crypto}){
 if(!keyPattern.test(authorizedObjectKey??"")||!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(ttl)||ttl<1||ttl>60)throw Error("invalid_grant");
 const payload=enc.encode(JSON.stringify({v:1,aud:audience,op:"read",key:authorizedObjectKey,iat:now,exp:now+ttl}));
 const key=await importKey(secret,cryptoProvider);
 return toHex(payload)+"."+toHex(await cryptoProvider.subtle.sign("HMAC",key,payload));
}
async function verifyReadGrant({grant,requestedKey,method="GET",secret,now=Math.floor(Date.now()/1000),cryptoProvider=crypto}){
 try{
  if(method!=="GET"||!keyPattern.test(requestedKey??"")||typeof grant!=="string"||grant.length>1500||!Number.isSafeInteger(now))return false;
  const parts=grant.split(".");if(parts.length!==2||parts[1].length!==64)return false;
  const payload=fromHex(parts[0]),signature=fromHex(parts[1]),key=await importKey(secret,cryptoProvider);
  if(!await cryptoProvider.subtle.verify("HMAC",key,signature,payload))return false;
  const p=JSON.parse(dec.decode(payload));
  return p.v===1&&p.aud===audience&&p.op==="read"&&p.key===requestedKey&&Object.keys(p).length===6&&Number.isSafeInteger(p.iat)&&Number.isSafeInteger(p.exp)&&p.iat>=0&&p.iat<=now&&p.exp>now&&p.exp-p.iat>=1&&p.exp-p.iat<=60;
 }catch{return false;}
}
async function readAuthorizedFixture({bucket,grant,requestedKey,method,secret,now,cryptoProvider=crypto}){
 if(!await verifyReadGrant({grant,requestedKey,method,secret,now,cryptoProvider}))return {status:404};
 try{
  const obj=await bucket.get(requestedKey);if(!obj||!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>512)return {status:404};
  const bytes=new Uint8Array(await obj.arrayBuffer());if(bytes.length!==obj.size)return {status:503};
  return {status:200,bytes};
 }catch{return {status:503};}
}



// The signing key is ephemeral, never supplied by callers, and never returned.
// All operations stay in the dedicated synthetic R2 test bucket.
async function authSmoke(env,uuid){
 if(!env.R2_TEST||env.R2_TEST_MODE!=="synthetic-only")return json({error:"test_bucket_not_configured"},503);
 const id=uuid().replaceAll("-","");if(!/^[a-f0-9]{32}$/.test(id))return json({error:"invalid_test_id"},500);
 const requestedKey=prefix+id+".bin",other=prefix+(id[0]==="a"?"b":"a")+id.slice(1)+".bin";
 const bucket=env.R2_TEST,secret=crypto.getRandomValues(new Uint8Array(32)),now=Math.floor(Date.now()/1000),bytes=enc.encode("IF SIGORTA AUTHORIZATION FIXTURE");
 let created=false,authorizedRead=false,wrongObjectBlocked=false,expiredBlocked=false,tamperedBlocked=false,wrongMethodBlocked=false,missingGrantBlocked=false,unauthorizedBucketReadsZero=false,cleanupVerified=false,reads=0;
 const guardedBucket={get:async k=>{reads++;return bucket.get(k)}};
 try{
  if(await bucket.head(requestedKey)!==null)throw Error("collision");
  if(!await bucket.put(requestedKey,bytes,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/octet-stream",cacheControl:"no-store"}}))throw Error("collision");
  created=true;
  const grant=await issueReadGrant({authorizedObjectKey:requestedKey,secret,now});
  const args={bucket:guardedBucket,grant,requestedKey,method:"GET",secret,now};
  const check=async change=>(await readAuthorizedFixture({...args,...change})).status===404;
  wrongObjectBlocked=await check({requestedKey:other});
  expiredBlocked=await check({now:now+60});
  tamperedBlocked=await check({grant:grant.slice(0,-1)+(grant.endsWith("0")?"1":"0")});
  wrongMethodBlocked=await check({method:"DELETE"});
  missingGrantBlocked=await check({grant:""});
  unauthorizedBucketReadsZero=reads===0;
  const allowed=await readAuthorizedFixture(args);
  authorizedRead=allowed.status===200&&equalBytes(allowed.bytes,bytes)&&reads===1;
 }catch{}
 finally{if(created){try{await bucket.delete(requestedKey);cleanupVerified=(await bucket.head(requestedKey))===null;}catch{}}secret.fill(0);}
 const result={syntheticOnly:true,authorizedRead,wrongObjectBlocked,expiredBlocked,tamperedBlocked,wrongMethodBlocked,missingGrantBlocked,unauthorizedBucketReadsZero,cleanupVerified,productionTouched:false};
 return authorizedRead&&wrongObjectBlocked&&expiredBlocked&&tamperedBlocked&&wrongMethodBlocked&&missingGrantBlocked&&unauthorizedBucketReadsZero&&cleanupVerified?json({status:"passed",...result}):json({error:"authorization_smoke_failed",...result},502);
}

export async function handle(request,env,uuid=()=>crypto.randomUUID(),sha256=digestHex,fetcher=fetch){
 if(typeof env.TEST_TOKEN!=="string"||env.TEST_TOKEN.length<24||request.headers.get("Authorization")!=="Bearer "+env.TEST_TOKEN)return json({error:"unauthorized"},401);
 const url=new URL(request.url);
 if(url.search)return json({error:"unexpected_query"},400);
 if(request.method==="GET"&&url.pathname==="/version")return json({status:"ready",syntheticOnly:true});
 if(request.method==="POST"&&url.pathname==="/auth-smoke")return authSmoke(env,uuid);
 if(request.method==="POST"&&url.pathname==="/staging-copy-smoke")return stagingCopySmoke(request,env,uuid,sha256,fetcher);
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
