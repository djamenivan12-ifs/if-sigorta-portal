// Local-only response/file comparison. No network replay, no report of raw URL,
// body, filename, digest or identity. Only an operator's existing-policy click.
const MAX=10*1024*1024;
function envelope(bytes){
 return bytes instanceof Uint8Array&&bytes.length>=16&&bytes.length<=MAX&&/^%PDF-\d\.\d(?:\r|\n)/.test(new TextDecoder().decode(bytes.slice(0,16)))&&/%%EOF[\t\r\n ]*$/.test(new TextDecoder().decode(bytes.slice(-1024)));
}
export async function compareObservedPdf({responses,downloads,overflow=false,metadataIncomplete=false,readFileBytes}){
 const base={mode:"local_response_comparison",cloudflareContacted:false,purchasePerformedByProbe:false,semanticIdentityVerified:false};
 const blocked=reason=>({...base,status:"blocked",reason,byteMatch:false});
 if(overflow||metadataIncomplete)return blocked("observation_incomplete");
 if(!Array.isArray(responses)||responses.length!==1||!Array.isArray(downloads)||downloads.length!==1)return blocked("ambiguous_transfer");
 const response=responses[0],download=downloads[0];
 try{
  const req=response.request();
  if(req.method()!=="GET"||req.resourceType()!=="xhr"||req.redirectedFrom()||response.status()!==200||response.fromServiceWorker())return blocked("unexpected_response");
  const url=new URL(response.url());
  if(url.protocol!=="https:"||url.origin==="https://skylinegroupsigorta.com")return blocked("unexpected_origin");
  if((await response.headerValue("content-type")??"").split(";")[0].trim().toLowerCase()!=="application/pdf")return blocked("unexpected_mime");
  const encoding=(await response.headerValue("content-encoding")??"identity").trim().toLowerCase();
  if(encoding!=="identity")return blocked("unsupported_encoding");
  const rawLength=await response.headerValue("content-length");
  if(rawLength!==null&&(!/^\d+$/.test(rawLength)||Number(rawLength)<16||Number(rawLength)>MAX))return blocked("invalid_declared_length");
  if(await response.finished()!==null)return blocked("response_incomplete");
  const {responseBodySize}=await req.sizes();
  if(!Number.isSafeInteger(responseBodySize)||responseBodySize<16||responseBodySize>MAX)return blocked("invalid_network_size");
  // Playwright's encoded network-size metric is not the PDF payload length.
  // Keep it bounded but report discrepancies separately from exact byte equality.
  const declaredLength=rawLength===null?null:Number(rawLength);
  if(await response.headerValue("content-range")!==null)return blocked("partial_response");
  const file=await readFileBytes(download,MAX);
  if(!envelope(file))return blocked("invalid_local_pdf");
  const sizeDiagnostics={declaredLengthPresent:declaredLength!==null,declaredMatchesFile:declaredLength===null?null:declaredLength===file.length,networkMatchesFile:responseBodySize===file.length,networkMatchesDeclared:declaredLength===null?null:responseBodySize===declaredLength};
  const failed=reason=>({...blocked(reason),sizeDiagnostics});
  // For identity encoding, a supplied Content-Length still must match the file.
  if(declaredLength!==null&&declaredLength!==file.length)return failed("declared_file_size_mismatch");
  // Without Content-Length, require the network size to match before reading.
  if(declaredLength===null&&responseBodySize!==file.length)return failed("unconfirmed_payload_size");
  const bytes=await response.body();
  if(!envelope(bytes)||bytes.length!==file.length)return failed("invalid_response_pdf");
  if(!bytes.every((b,i)=>b===file[i]))return failed("response_file_mismatch");
  return {...base,status:"passed",byteMatch:true,pdfEnvelopeVerified:true,oneResponse:true,oneDownload:true,sizeDiagnostics};
 }catch{return blocked("comparison_failed");}
}
export function observePdfTransfer(page){
 const requests=new Set(),responses=[],downloads=[],pending=new Set();
 let active=true,overflow=false,metadataIncomplete=false;
 const onRequest=req=>{
  if(!active||req.resourceType()!=="xhr")return;
  if(requests.size>=50){overflow=true;return;}
  requests.add(req);
 };
 const onResponse=res=>{
  if(!active||!requests.has(res.request()))return;
  const task=(async()=>{try{
   const mime=(await res.headerValue("content-type")??"").split(";")[0].trim().toLowerCase();
   if(mime==="application/pdf")responses.push(res);
  }catch{metadataIncomplete=true;}})();
  pending.add(task);task.finally(()=>pending.delete(task));
 };
 const onDownload=d=>{if(active){if(downloads.length>=2)overflow=true;else downloads.push(d);}};
 const listeners=[["request",onRequest],["response",onResponse],["download",onDownload]];
 for(const [e,f] of listeners)page.on(e,f);
 return {async stop(readFileBytes){
  if(!active)throw Error("already_stopped");active=false;
  for(const [e,f] of listeners)page.off(e,f);
  let timer;await Promise.race([Promise.allSettled([...pending]),new Promise(resolve=>{timer=setTimeout(resolve,2000)})]);clearTimeout(timer);
  const report=await compareObservedPdf({responses,downloads,overflow,metadataIncomplete:metadataIncomplete||pending.size>0,readFileBytes});
  requests.clear();responses.length=0;downloads.length=0;return report;
 }};
}
