import {preferredIdentity} from "./client-profile.mjs";
import {validReviewTarget,reviewDownloadedPdf} from "./policy-text-review.mjs";
import {checkPolicyBinding} from "./pilot-policy-binding.mjs";
import {downloadPolicyPreview} from "./history-download.mjs";
const base={mode:"issued_policy_recovery_preview",purchasePerformed:false,uploadedToIfSigorta:false,documentContentVerified:false,debitVerified:false,automaticFinalizationAllowed:false,automaticRetryAllowed:false};
export function buildBoundReviewTarget(client,target){
 if(checkPolicyBinding(client,target,{pair:false}).status!=="local_dossier_matches")return null;
 return enrich(client,target);
}
function enrich(client,target){
 try{
  const t={...target,documentId:preferredIdentity(client).value,originalNationality:client.nationality};
  return validReviewTarget(t)?t:null;
 }catch{return null;}
}
export function buildBoundPairReviewTargets(client,config){
 if(checkPolicyBinding(client,config,{pair:true}).status!=="local_dossier_matches")return null;
 const policies=config.policies.map(p=>enrich(client,p));
 return policies.every(Boolean)?{...config,policies}:null;
}
export async function recoverIssuedPolicy(page,bound,correlation,ask,{download=downloadPolicyPreview,review=reviewDownloadedPdf}={}){
 const blocked=(reason,extra={})=>({...base,status:"blocked",reason,...extra});
 if(correlation?.status!=="visible_correlation_pending_independent_review"||correlation.identityMatches!==true||correlation.coverageMatches!==true||correlation.matchedPolicyRows!==1||correlation.matchedDebitRows!==1||correlation.purchasePerformed!==false||correlation.automaticFinalizationAllowed!==false)return blocked("report_correlation_required");
 const target=buildBoundReviewTarget(bound?.client,bound?.config);
 if(!target)return blocked("bound_document_target_invalid");
 let downloaded;
 try{
  downloaded=await download(page,target,ask);
  if(downloaded?.status!=="downloaded_pending_content_review")return blocked("download_not_confirmed",{downloadPerformed:downloaded?.downloadPerformed??null});
  const match=/^test-results\/policy-downloads\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf)$/iu.exec(downloaded.localFile??"");
  if(!match)return blocked("invalid_download_path",{downloadPerformed:true});
  const result=await review(match[1],target,{fields:true});
  const checks=result?.checks;
  const keys=["policyNumber","insuredName","startDate","endDate","documentId","originalNationality"];
  if(result?.status!=="field_diagnostics_only"||result.allOnSamePage!==true||!keys.every(k=>checks?.[k]===true))return blocked("document_values_not_confirmed",{downloadPerformed:true,localFile:downloaded.localFile,review:result});
  return {...base,status:"downloaded_pending_visual_and_financial_review",downloadPerformed:true,localFile:downloaded.localFile,review:result};
 }catch{return blocked("recovery_interrupted",{downloadPerformed:downloaded?.downloadPerformed??null});}
}
