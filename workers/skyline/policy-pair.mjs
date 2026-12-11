import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {coverageAnniversary} from "./supervised-prepare.mjs";
import {validReviewTarget,reviewDownloadedPdf} from "./policy-text-review.mjs";
import {previewHistoryMatch} from "./history-match.mjs";
import {downloadPolicyPreview} from "./history-download.mjs";
const norm=s=>String(s??"").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleUpperCase("tr");
export function validatePolicyPair(config){
 if(!config||config.durationYears!==2||!Array.isArray(config.policies)||config.policies.length!==2)return false;
 const [a,b]=config.policies;
 if(!validReviewTarget(a)||!validReviewTarget(b)||a.policyNumber.toUpperCase()===b.policyNumber.toUpperCase()||norm(a.fullName)!==norm(b.fullName))return false;
 return a.endDate===coverageAnniversary(a.startDate,1)&&b.startDate===a.endDate&&b.endDate===coverageAnniversary(a.startDate,2);
}
// Each annual reference must come from independently confirmed already-issued
// policies. No new purchase, no search by name alone, no automatic retry.
export async function previewPolicyPair(page,config,ask,{match=previewHistoryMatch,download=downloadPolicyPreview,review=reviewDownloadedPdf,fingerprint=async file=>{
 const bytes=await readFile(new URL(file,import.meta.url));
 return createHash("sha256").update(bytes).digest("hex");
 }}={}){
 const base={mode:"two_year_policy_preview",purchasePerformed:false,documentContentVerified:false,uploadedToIfSigorta:false,automaticFinalizationAllowed:false};
 const documents=[];
 const finish=(status,reason)=>({...base,status,...(reason?{reason}:{}),downloadedCount:documents.filter(d=>d.download?.downloadPerformed===true).length,documents});
 if(!validatePolicyPair(config))return finish("blocked","invalid_or_noncontinuous_policy_pair");
 const targets=config.policies.map(p=>({policyNumber:p.policyNumber,fullName:p.fullName,startDate:p.startDate,endDate:p.endDate}));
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
   if(item.review.status!=="expected_values_present")return finish("blocked","year_"+(i+1)+"_text_review_failed");
  }catch{return finish("blocked","year_"+(i+1)+"_interrupted");}
 }
 return finish("two_pdfs_pending_field_review");
}
