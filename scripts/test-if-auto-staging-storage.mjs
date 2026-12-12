import assert from "node:assert/strict";
const audience="if-auto-staging-storage-smoke",endpoint="https://zgqbjbrsagsbliemytqo.supabase.co/functions/v1/if-auto-staging-storage-smoke";
let phase="anonymous_check";
try{
 // Regression after staged PT409 changes: the original hosted probe must still
 // reject unsupported methods and unauthenticated calls before any fixture writes.
 const unsupported=await fetch(endpoint,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000)});
 assert.equal(unsupported.status,405);
 await unsupported.body?.cancel();
 const anonymous=await fetch(endpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000)});
 assert.equal(anonymous.status,401);
 await anonymous.body?.cancel();
 phase="oidc_url";
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 if(url.protocol!=="https:"||url.username||url.password||url.port||!(/^[a-z0-9-]+\.actions\.githubusercontent\.com$/.test(url.hostname)))throw Error("invalid_oidc_endpoint");
 url.searchParams.set("audience",audience);
 phase="oidc_token";
 const tokenResponse=await fetch(url,{headers:{Authorization:"Bearer "+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!tokenResponse.ok)throw Error("oidc_request_failed");
 const {value}=await tokenResponse.json();
 if(typeof value!=="string")throw Error("invalid_oidc_response");
 phase="authenticated_probe";
 const result=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+value},redirect:"error",signal:AbortSignal.timeout(90000)});
 const contentType=result.headers.get("content-type")??"";
 assert.match(contentType,/^application\/json(?:;|$)/i);
 const body=await result.json();
 if(!result.ok){console.error(JSON.stringify({status:"blocked",http:result.status,error:["unauthorized","wrong_environment","gate_not_closed","probe_unavailable_or_used","synthetic_storage_probe_failed","unavailable"].includes(body.error)?body.error:"unexpected_response",phase:["create_fixture_actors","storage","transaction"].includes(body.phase)?body.phase:undefined}));process.exitCode=1;}
 else{
  assert.equal(body.status,"staging_storage_verified");
  for(const field of ["authenticatedGitHubWorkflow","hostedDatabaseRead","automationDisabled","uploadVerified","copyVerified","byteIntegrityVerified","anonymousDownloadBlocked","temporaryFilesRemoved","temporaryActorsRemoved","hostedTransactionalCompletionVerified","accountingFreezeVerified","twoDistinctAnnualFiles","missingPreparationRejected","uniqueOutboxVerified","transactionRolledBack"])assert.equal(body[field],true);
  for(const field of ["realCustomerDataUsed","providerContacted","purchasePerformed"])assert.equal(body[field],false);
  console.log(JSON.stringify({regression:"post_staging_nationality_archive_foundation",...body},null,2));
  phase="replay_check";
  const replay=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+value},redirect:"error",signal:AbortSignal.timeout(15000)});
  assert.equal(replay.status,409);await replay.body?.cancel();console.log("Replay blocked.");
 }
}catch{console.error(JSON.stringify({status:"staging_probe_failed",phase}));process.exitCode=1;}
