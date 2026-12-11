import assert from "node:assert/strict";
const audience="if-auto-staging-storage-smoke",endpoint="https://zgqbjbrsagsbliemytqo.supabase.co/functions/v1/if-auto-staging-storage-smoke";
try{
 const anonymous=await fetch(endpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000)});
 assert.equal(anonymous.status,401);
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 if(url.protocol!=="https:"||url.hostname!=="token.actions.githubusercontent.com")throw Error("invalid_oidc_endpoint");
 url.searchParams.set("audience",audience);
 const tokenResponse=await fetch(url,{headers:{Authorization:"Bearer "+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!tokenResponse.ok)throw Error("oidc_request_failed");
 const {value}=await tokenResponse.json();
 if(typeof value!=="string")throw Error("invalid_oidc_response");
 const result=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+value},redirect:"error",signal:AbortSignal.timeout(45000)});
 const body=await result.json();
 if(!result.ok){console.error(JSON.stringify({status:"blocked",http:result.status,error:["unauthorized","wrong_environment","gate_not_closed","probe_unavailable_or_used","synthetic_storage_probe_failed","unavailable"].includes(body.error)?body.error:"unexpected_response"}));process.exitCode=1;}
 else{
  assert.equal(body.status,"staging_storage_verified");
  for(const field of ["authenticatedGitHubWorkflow","hostedDatabaseRead","automationDisabled","uploadVerified","copyVerified","byteIntegrityVerified","anonymousDownloadBlocked","temporaryFilesRemoved"])assert.equal(body[field],true);
  for(const field of ["realCustomerDataUsed","providerContacted","purchasePerformed"])assert.equal(body[field],false);
  console.log(JSON.stringify(body,null,2));
  const replay=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+value},redirect:"error",signal:AbortSignal.timeout(15000)});
  assert.equal(replay.status,409);console.log("Replay blocked.");
 }
}catch{console.error("Staging storage smoke failed; no credentials or response bodies printed.");process.exitCode=1;}
