import test from "node:test";
import assert from "node:assert/strict";
import {validatePolicyPair,previewPolicyPair,diagnosePolicyPair} from "./policy-pair.mjs";
const a={policyNumber:"123456789",fullName:"TEST EXEMPLE",startDate:"2027-01-01",endDate:"2028-01-01"};
const b={...a,policyNumber:"987654321",startDate:"2028-01-01",endDate:"2029-01-01"};
const config={durationYears:2,policies:[a,b]};
test("shared or distinct references allowed with distinct continuous annual periods",()=>{
 assert(validatePolicyPair(config));
 assert(validatePolicyPair({...config,policies:[a,{...b,policyNumber:a.policyNumber}]}));
 for(const changed of [{...b,startDate:a.startDate},{...b,fullName:"OTHER NAME"},{...b,startDate:"2028-01-02"},{...b,endDate:"2030-01-01"}])assert(!validatePolicyPair({...config,policies:[a,changed]}));
 assert(!validatePolicyPair({...config,policies:[a]}));
 assert(!validatePolicyPair({...config,policies:[b,a]}));
});
function fixture({failMatch=false,failSecond=false,samePdf=false,failReview=false}={}){
 let calls=0,downloads=0;
 const deps={
 match:async()=>({status:++calls===2&&failMatch?"policy_not_visible":"exact_visible_match"}),
 download:async()=>{
  downloads++;
  if(downloads===2&&failSecond)return {status:"blocked",downloadPerformed:false};
  return {status:"downloaded_pending_content_review",downloadPerformed:true,localFile:"test-results/policy-downloads/00000000-0000-0000-0000-00000000000"+downloads+".pdf"};
 },
 fingerprint:async file=>samePdf?"same":file,
 review:async()=>({status:failReview?"manual_review_required":"expected_values_present",documentContentVerified:false})
 };
 return {deps,count:()=>downloads};
}
test("both matched before consent; missing annual policy or cancellation never downloads",async()=>{
 const f=fixture({failMatch:true});
 assert.equal((await previewPolicyPair(null,config,async()=>"DEUXPDF",f.deps)).status,"blocked");assert.equal(f.count(),0);
 const g=fixture();
 assert.equal((await previewPolicyPair(null,config,async()=>"STOP",g.deps)).reason,"operator_cancelled");assert.equal(g.count(),0);
});
test("two successful PDFs still require field review and cannot finalize",async()=>{
 const f=fixture();
 const out=await previewPolicyPair(null,config,async()=>"DEUXPDF",f.deps);
 assert.equal(out.status,"two_pdfs_pending_field_review");assert.equal(out.downloadedCount,2);assert.equal(out.documentContentVerified,false);assert.equal(out.automaticFinalizationAllowed,false);assert(!JSON.stringify(out).includes(a.fullName));
});
test("partial failure, identical files and missing expected values block",async()=>{
 const f=fixture({failSecond:true});const out=await previewPolicyPair(null,config,async()=>"DEUXPDF",f.deps);
 assert.equal(out.status,"blocked");assert.equal(out.downloadedCount,1);assert.equal(f.count(),2);
 const g=fixture({samePdf:true});assert.equal((await previewPolicyPair(null,config,async()=>"DEUXPDF",g.deps)).reason,"identical_pdf_files");
 const h=fixture({failReview:true});assert.equal((await previewPolicyPair(null,config,async()=>"DEUXPDF",h.deps)).reason,"year_1_text_review_failed");assert.equal(h.count(),1);
});

test("offline diagnostics identify failed condition without disclosing values",()=>{
 const result=diagnosePolicyPair({...config,policies:[a,{...b,startDate:"2028-01-02"}]});
 assert.equal(result.checks.continuousCoverage,false);
 assert.equal(result.years[1].annualAnniversary,false);
 assert.equal(result.valid,false);
 assert.equal(result.purchasePerformed,false);
 assert(!JSON.stringify(result).includes(a.fullName));
 assert(!JSON.stringify(result).includes(a.policyNumber));
 const missing=diagnosePolicyPair({...config,policies:[a,null]});
 assert.equal(missing.years[1].validNumber,false);
 assert.equal(missing.years[1].validName,false);
 assert.equal(missing.years[1].validStart,false);
 assert.equal(missing.checks.continuousCoverage,null);
 assert.equal(diagnosePolicyPair(config).valid,true);
});

test("shared policy number is informative, not a rejection",()=>{
 const report=diagnosePolicyPair({...config,policies:[a,{...b,policyNumber:a.policyNumber}]});
 assert.equal(report.checks.distinctPolicyNumbers,false);
 assert.equal(report.checks.distinctPolicyPeriods,true);
 assert.equal(report.valid,true);
});

test("compatible masked annual PDF permits collection only; conflicts and missing values still stop",async()=>{
 const bound={...config,policies:config.policies.map(p=>({...p,documentId:"ZX12345678",originalNationality:"Kamerun"}))};
 const checks={policyNumber:true,insuredName:true,startDate:true,endDate:true,originalNationality:true,documentId:false};
 for(const scenario of ["compatible","conflict","missing"]){
  const f=fixture();
  f.deps.review=async(file,target,{fields=false}={})=>fields?{status:"field_diagnostics_only",checks,candidatePages:[{fields:{documentId:{maskedPresentation:{prefixCompatible:1,prefixIncompatible:scenario==="conflict"?1:0}}}}]}:{status:"manual_review_required",checks:{...checks,startDate:scenario!=="missing"}};
  const r=await previewPolicyPair(null,bound,async()=>"DEUXPDF",f.deps);
  assert.equal(r.documentContentVerified,false);assert.equal(r.automaticFinalizationAllowed,false);assert.equal(r.uploadedToIfSigorta,false);
  if(scenario==="compatible"){assert.equal(r.status,"two_pdfs_pending_field_review");assert.equal(r.downloadedCount,2);assert(r.documents.every(d=>d.maskedIdentityManualReviewRequired===true));}
  else{assert.equal(r.reason,"year_1_text_review_failed");assert.equal(f.count(),1);}
 }
});
