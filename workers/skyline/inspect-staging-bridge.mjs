import { STAGING_PREVIEW_HOST, isStagingDossierClientConfigValid } from "./staging-dossier-preview.mjs";
import { probeStagingWorkerStatus } from "./staging-worker-status-client.mjs";

const config={
 baseUrl:process.env.IF_AUTO_STAGING_BASE_URL?.trim()||`https://${STAGING_PREVIEW_HOST}`,
 allowedHost:STAGING_PREVIEW_HOST,
 secret:process.env.IF_AUTO_STAGING_WORKER_SECRET?.trim(),
 vercelBypass:process.env.IF_AUTO_STAGING_VERCEL_BYPASS?.trim(),
};
if(!isStagingDossierClientConfigValid(config)){
 console.log(JSON.stringify({status:"blocked",reason:"invalid_staging_configuration",canClaim:false,canPurchase:false,canUpload:false},null,2));
 process.exitCode=1;
}else{
 const result=await probeStagingWorkerStatus(config);
 console.log(JSON.stringify(result,null,2));
 if(result.status!=="connected_staging_status_only")process.exitCode=1;
}