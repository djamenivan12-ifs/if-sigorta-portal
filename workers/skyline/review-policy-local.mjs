import {loadBoundPolicy} from "./pilot-policy-binding.mjs";
import {reviewDownloadedPdf} from "./policy-text-review.mjs";
import {buildBoundReviewTarget} from "./bound-document-review.mjs";
try{
 const bound=await loadBoundPolicy();
 if(!bound.config){console.log(JSON.stringify(bound.report,null,2));process.exitCode=1;}
 else { const target=buildBoundReviewTarget(bound.client,bound.config);
 if(!target){console.log(JSON.stringify({status:"blocked",reason:"bound_document_target_invalid"}));process.exitCode=1;}
 else {
 const result=await reviewDownloadedPdf(process.argv[2],target,{fields:process.argv.includes("--fields")});
 console.log(JSON.stringify(result,null,2));
 if(!["expected_values_present","field_diagnostics_only"].includes(result.status)||result.allOnSamePage!==true)process.exitCode=1;
 }
 }
}catch{
 console.error("Lecture locale impossible. Vérifiez policy.local.json et le nom du fichier PDF. Aucune donnée envoyée.");
 process.exitCode=1;
}
