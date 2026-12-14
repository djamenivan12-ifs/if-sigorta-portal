import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {coverageAnniversary} from "./supervised-prepare.mjs";
import {validReviewTarget,reviewDownloadedPdf} from "./policy-text-review.mjs";
import {validPolicyTarget,previewHistoryMatch} from "./history-match.mjs";
import {downloadPolicyPreview} from "./history-download.mjs";
const norm=s=>String(s??"").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleUpperCase("tr");
function validDate(s){
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(s))return false;
 const d=new Date(s+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
export function diagnosePolicyPair(config){
 const checks={durationIsTwo:config?.durationYears===2,exactlyTwoPolicies:Array.isArray(config?.policies)&&config.policies.length===2};
 const policies=checks.exactlyTwoPolicies?config.policies:[];
 const sample={policyNumber:"123456789",fullName:"TEST EXEMPLE",startDate:"2027-01-01"};
 const years=policies.map((p,i)=>{
  const validNumber=validPolicyTarget({...sample,policyNumber:p?.policyNumber});
  const validName=validPolicyTarget({...sample,fullName:p?.fullName});
  const validStart=validDate(p?.startDate),validEnd=validDate(p?.endDate);
  return {year:i+1,validNumber,validName,validStart,validEnd,datesInOrder:validStart&&validEnd?p.endDate>p.startDate:null,annualAnniversary:validStart&&validEnd?p.endDate===coverageAnniversary(p.startDate,1):null};
 });
 const [a,b]=policies;
 checks.distinctPolicyNumbers=years.length===2&&years.every(y=>y.validNumber)?a.policyNumber.toUpperCase()!==b.policyNumber.toUpperCase():null;
 checks.distinctPolicyPeriods=years.length===2&&years.every(y=>y.validStart)?a.startDate!==b.startDate:null;
 checks.sameInsured=years.length===2&&years.every(y=>y.validName)?norm(a.fullName)===norm(b.fullName):null;
 checks.continuousCoverage=years.length===2&&years[0].validEnd&&years[1].validStart?a.endDate===b.startDate:null;
 checks.totalTwoYears=years.length===2&&years[0].validStart&&years[1].validEnd?b.endDate===coverageAnniversary(a.startDate,2):null;
 // Shared reference is valid; distinct continuous periods identify annual records.
 const valid=checks.durationIsTwo&&checks.exactlyTwoPolicies&&validReviewTarget(a)&&validReviewTarget(b)&&checks.distinctPolicyPeriods===true&&checks.sameInsured===true&&checks.continuousCoverage===true&&years[0].annualAnniversary===true&&checks.totalTwoYears===true;
 return {mode:"local_pair_diagnostics",status:valid?"valid_local_pair":"invalid_local_pair",valid,checks,years,downloadPerformed:false,purchasePerformed:false};
}
export function validatePolicyPair(config){return diagnosePolicyPair(config).valid;}
// Each annual reference must come from independently confirmed already-issued
// policies. No new purchase, no search by name alone, no automatic retry.
export async function previewPolicyPair(page,config,ask,{match=previewHistoryMatch,download=downloadPolicyPreview,review=reviewDownloadedPdf,fingerprint=async file=>{
 const bytes=await readFile(new URL(file,import.meta.url));
 return createHash("sha256").update(bytes).digest("hex");
 }}={}){
 const base={mode:"two_year_policy_preview",purchasePerformed:false,documentContentVerified:false,uploadedToIfSigorta:false,automaticFinalizationAllowed:false};
 const documents=[];
 const finish=(status,reason)=>({...base,status,...(reason?{reason}:{}),downloadedCount:documents.filter(d=>d.download?.downloadPerformed===true).length,documents});
 const diagnostics=diagnosePolicyPair(config);
 if(!diagnostics.valid)return {...finish("blocked","invalid_or_noncontinuous_policy_pair"),diagnostics};
 const targets=config.policies.map(p=>({policyNumber:p.policyNumber,fullName:p.fullName,startDate:p.startDate,endDate:p.endDate,...(p.documentId!==undefined?{documentId:p.documentId}:{}),...(p.originalNationality!==undefined?{originalNationality:p.originalNationality}:{})}));
 for(let i=0;i<2;i++){
  const result=await match(page,targets[i]);
  if(result.status!=="exact_visible_match")return finish("blocked","year_"+(i+1)+"_"+result.status);
 }
 if(await ask("Deux polices existantes identifiées. Tapez DEUXPDF pour télécharger les deux documents, ou STOP. ")!=="DEUXPDF")return finish("blocked","operator_cancelled");
 const hashes=new Set();
 for(let i=0;i<2;i++){
  const item={year:i+1};documents.push(item);
  try{
   const result=await download(page,targets[i],async()=>"TELECHARGER");
   item.download=result;
   if(result.status!=="downloaded_pending_content_review")return finish("blocked","year_"+(i+1)+"_download_failed");
   if(!/^test-results\/policy-downloads\/[0-9a-f-]{36}\.pdf$/iu.test(result.localFile??""))return finish("blocked","invalid_local_download_path");
   const hash=await fingerprint(result.localFile);
   if(hashes.has(hash))return finish("blocked","identical_pdf_files");
   hashes.add(hash);
   item.review=await review(result.localFile.split("/").at(-1),targets[i]);
   if(item.review.status!=="expected_values_present"){
    // A masked identity is not a match. Allow collection of the other
    // independently matched annual PDF only for a compatible masked field
    // with all five remaining expected values present and no conflicting mask.
    const keys=["policyNumber","insuredName","startDate","endDate","originalNationality"];
    if(item.review.status!=="manual_review_required"||!targets[i].documentId||!targets[i].originalNationality||item.review.checks?.documentId!==false||!keys.every(k=>item.review.checks?.[k]===true))return finish("blocked","year_"+(i+1)+"_text_review_failed");
    const detail=await review(result.localFile.split("/").at(-1),targets[i],{fields:true});
    const pages=detail?.candidatePages??[];
    const masks=pages.map(p=>p.fields?.documentId?.maskedPresentation).filter(Boolean);
    if(detail?.status!=="field_diagnostics_only"||detail.checks?.documentId!==false||!keys.every(k=>detail.checks?.[k]===true)||!masks.some(m=>m.prefixCompatible>0)||masks.some(m=>m.prefixIncompatible>0))return finish("blocked","year_"+(i+1)+"_text_review_failed");
    item.review=detail;
    item.maskedIdentityManualReviewRequired=true;
   }
  }catch{return finish("blocked","year_"+(i+1)+"_interrupted");}
 }
 return finish("two_pdfs_pending_field_review");
}
