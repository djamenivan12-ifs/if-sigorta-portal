// One permit for the entire isolated deployment; no reset, expiry or release API.
const key="login-preview-consumed-v1";
const id="if-auto-hosted-login-preview-v1";
export async function consumeOnce(storage){
 if(typeof storage?.transaction!=="function")return false;
 try{
  return await storage.transaction(async tx=>{
   if(await tx.get(key)!==undefined)return false;
   await tx.put(key,true);
   return true;
  })===true;
 }catch{return false;}
}
export async function consumeHostedLoginPermit(namespace){
 try{
  const stub=namespace.get(namespace.idFromName(id));
  return await stub.consume()===true;
 }catch{return false;}
}

 // Read-only inspection; never changes or resets the durable marker.
export async function inspectConsumedPermit(storage){
 try{const value=await storage.get(key);return value===true?"consumed":value===undefined?"unused":"unknown";}catch{return "unknown";}
}
