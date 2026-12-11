import {validWorkerSecret,PROTOCOL} from "./worker-status-contract.mjs";
export async function probeWorkerStatus({baseUrl,secret,allowLoopback=false,fetcher=fetch}={}){
 const failure=reason=>({status:"blocked",reason,canClaim:false,canPurchase:false,canUpload:false});
 if(!validWorkerSecret(secret))return failure("invalid_worker_secret");
 let u;
 try{
  u=new URL(baseUrl);
  const local=allowLoopback&&u.protocol==="http:"&&u.hostname==="127.0.0.1";
  if((u.protocol!=="https:"&&!local)||u.username||u.password||u.search||u.hash||u.pathname!=="/")return failure("invalid_base_url");
 }catch{return failure("invalid_base_url");}
 try{
  const response=await fetcher(new URL("/api/if-auto/status",u),{method:"GET",headers:{Authorization:"Bearer "+secret,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!response.ok)return failure("http_"+response.status);
  const text=await response.text();
  if(text.length>4096)return failure("unexpected_response");
  const data=JSON.parse(text);
  const keys=["protocol","mode","enabled","workerReady","revision","canClaim","canPurchase","canUpload"];
  if(!data||typeof data!=="object"||Object.keys(data).length!==keys.length||keys.some(k=>!Object.hasOwn(data,k))||data.protocol!==PROTOCOL||data.mode!=="status_only"||typeof data.enabled!=="boolean"||!Number.isSafeInteger(data.revision)||data.revision<0||["workerReady","canClaim","canPurchase","canUpload"].some(k=>data[k]!==false))return failure("unexpected_response");
  return {status:"connected_status_only",...data};
 }catch{return failure("connection_failed");}
}
