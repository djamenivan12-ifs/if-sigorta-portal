// Hosted synthetic workflow only. No real queue, data, claim, purchase or upload.
// Explicit supported staging versions; all three replies must use one version.
const ROOT="https://if-auto-test.djamenivan12.workers.dev";
const MAX_BODY=4096;
async function readBounded(response){
 if(!response.body)throw Error("missing_response");
 const reader=response.body.getReader();let n=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY){await reader.cancel();throw Error("response_too_large");}chunks.push(value);}}finally{reader.releaseLock();}
 const result=new Uint8Array(n);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(result));
}
const versions=new Set(["staging-v1","staging-cron-v2"]);
const keys=["enabled","workerReady","canClaim","canPurchase","canUpload","browserUsed"];
function closed(data){return data?.status==="connected_read_only"&&data.environment==="staging"&&versions.has(data.version)&&keys.every(k=>data[k]===false)&&Number.isSafeInteger(data.revision)&&data.revision>=0;}
const pair=(arr,check)=>Array.isArray(arr)&&arr.length===2&&arr.every(check);
function browserPassed(d,version){return d?.status==="passed"&&d.version===version&&["formRules","ambiguousFormBlocked","annualPairMatched","responseTransfersVerified","duplicatePeriodBlocked","syntheticOnly"].every(k=>d[k]===true)&&d.networkAttempts===0&&pair(d.pdfBytes,x=>x===601)&&pair(d.pdfRequests,x=>x===1)&&pair(d.jsonRequests,x=>x===1)&&pair(d.responseBodyVerified,x=>typeof x==="boolean")&&pair(d.xhrCaptureVerified,x=>typeof x==="boolean")&&d.responseBodyVerified.every((x,i)=>x||d.xhrCaptureVerified[i])&&d.nativeDownloadsVerified===false;}
export async function runHostedSynthetic({token,fetcher=fetch}={}){
 const report=(status,extra={})=>({status,environment:"staging",syntheticOnly:true,providerContacted:false,purchasePerformed:false,claimPerformed:false,uploadPerformed:false,retryAllowed:false,...extra});
 if(typeof token!=="string"||token.length<24||token.length>256||!/^[-_a-zA-Z0-9]+$/.test(token))return report("blocked",{reason:"invalid_test_token"});
 async function call(path,method){
  const r=await fetcher(ROOT+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(method==="POST"?65000:12000)});
  if(!r.ok){await r.body?.cancel();return null;}
  return readBounded(r);
 }
 let phase="preflight";let browserAttempted=false;
 try{
  const initial=await call("/staging-status","GET");
  if(!closed(initial))return report("blocked",{reason:"staging_gate_unverified",browserAttempted});
  phase="browser";browserAttempted=true;
  const browser=await call("/xhr","POST");
  if(!browserPassed(browser,initial.version))return report("blocked",{reason:"browser_rehearsal_unverified",browserAttempted});
  phase="postflight";
  const end=await call("/staging-status","GET");
  if(!closed(end)||end.revision!==initial.revision||end.version!==initial.version)return report("blocked",{reason:"staging_gate_changed_or_unverified",browserAttempted});
  return report("passed",{closedGateBefore:true,closedGateAfter:true,revision:end.revision,pdfBytes:browser.pdfBytes,browserMs:Number.isSafeInteger(browser.browserMs)&&browser.browserMs>=0?browser.browserMs:null,browserAttempted});
 }catch{return report("blocked",{reason:phase+"_unavailable",browserAttempted});}
}
