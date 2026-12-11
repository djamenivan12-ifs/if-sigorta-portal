// Synthetic staging transport candidate. No provider config, network replay,
// live route or storage. Caller must independently verify policy identity.
const MAX=10*1024*1024;
export function approvedPdfEndpoint(raw,endpoint){
 try{
  const u=new URL(raw),e=new URL(endpoint);
  return e.protocol==="https:"&&e.hostname.endsWith(".invalid")&&!e.username&&!e.password&&!e.search&&!e.hash&&u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&u.origin===e.origin&&u.pathname===e.pathname;
 }catch{return false;}
}
export async function readSyntheticPdfResponse(responses,{endpoint}={}){
 const fail=reason=>({status:"blocked",reason,bytes:null});
 if(!Array.isArray(responses)||responses.length!==1)return fail("ambiguous_response");
 try{
  const res=responses[0],req=res.request();
  if(!approvedPdfEndpoint(res.url(),endpoint))return fail("endpoint_not_approved");
  if(req.method()!=="GET"||req.resourceType()!=="xhr"||req.redirectedFrom()||res.status()!==200||res.fromServiceWorker())return fail("unexpected_response");
  if((await res.headerValue("content-type")??"").split(";")[0].trim().toLowerCase()!=="application/pdf")return fail("unexpected_mime");
  if((await res.headerValue("content-encoding")??"identity").trim().toLowerCase()!=="identity"||await res.headerValue("content-range")!==null)return fail("unsupported_transfer");
  const length=await res.headerValue("content-length");
  if(typeof length!=="string"||!/^\d+$/.test(length)||Number(length)<16||Number(length)>MAX)return fail("invalid_declared_length");
  if(await res.finished()!==null)return fail("incomplete_response");
  const size=(await req.sizes()).responseBodySize;
  if(!Number.isSafeInteger(size)||size<16||size>MAX)return fail("invalid_network_size");
  const bytes=await res.body();
  if(!(bytes instanceof Uint8Array)||bytes.length!==Number(length)||bytes.length>MAX)return fail("invalid_payload_size");
  const decoder=new TextDecoder();
  if(!/^%PDF-\d\.\d(?:\r|\n)/.test(decoder.decode(bytes.slice(0,16)))||!/%%EOF[\t\r\n ]*$/.test(decoder.decode(bytes.slice(-1024))))return fail("invalid_pdf_envelope");
  return {status:"candidate",bytes,networkMatchesDeclared:size===Number(length),semanticIdentityVerified:false,syntheticOnly:true};
 }catch{return fail("transport_failed");}
}
