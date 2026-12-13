// A POST without payload may expose an empty ReadableStream on Cloudflare.
export async function isEmptyFixtureRequest(request){
 if(request.bodyUsed)return false;
 const length=request.headers.get("content-length");
 if(length!==null&&length!=="0")return false;
 if(request.body===null)return true;
 let reader;
 try{
  reader=request.body.getReader();
  // Bound inspection. Accept only a stream that immediately ends or contains
  // at most a few empty chunks. Never buffer a supplied payload.
  for(let i=0;i<4;i++){
   const {done,value}=await reader.read();
   if(done)return true;
   if(!(value instanceof Uint8Array)||value.byteLength!==0)return false;
  }
  return false;
 }catch{return false;}
 finally{if(reader){try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}}
}
