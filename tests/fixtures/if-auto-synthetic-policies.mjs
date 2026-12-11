import {PDFDocument,StandardFonts} from "pdf-lib";
import {createHash} from "node:crypto";
import {extractLocalPdf,validReviewTarget} from "../../workers/skyline/policy-text-review.mjs";
import {coverageAnniversary} from "../../workers/skyline/supervised-prepare.mjs";
// TEST FIXTURE ONLY. Not imported by app or worker. It intentionally accepts a
// made-up layout, never a real insurer PDF or a production storage client.
const marker="IF AUTO SYNTHETIC TEST ONLY";
const fields=t=>[marker,"POLICY NUMBER: "+t.policyNumber,"INSURED NAME: "+t.fullName,"DOCUMENT ID: "+t.documentId,"START DATE: "+t.startDate,"END DATE: "+t.endDate,"ORIGINAL NATIONALITY: "+t.originalNationality];
const valid=t=>validReviewTarget(t)&&typeof t.documentId==="string"&&/^TEST[A-Z0-9-]{1,60}$/u.test(t.documentId)&&typeof t.originalNationality==="string"&&/^[A-Z]{2}$/u.test(t.originalNationality);
const digest=b=>createHash("sha256").update(b).digest("hex");
export async function createSyntheticPolicyPdf(target){
 if(!valid(target))throw Error("invalid_fixture_target");
 const pdf=await PDFDocument.create(),page=pdf.addPage([595,842]),font=await pdf.embedFont(StandardFonts.Helvetica);
 fields(target).forEach((line,i)=>page.drawText(line,{x:50,y:780-i*32,size:12,font}));
 return Buffer.from(await pdf.save({useObjectStreams:false}));
}
export async function verifySyntheticPolicyPdf(bytes,target){
 if(!valid(target))throw Error("invalid_fixture_target");
 const pages=await extractLocalPdf(bytes);
 // This fixture's declared layout is exactly seven distinct labeled lines on
 // one page. Presence of the values elsewhere is not sufficient.
 const actual=pages.length===1?pages[0].split(/\r?\n/u).map(s=>s.trim().replace(/ +/gu," ")).filter(Boolean):[];
 const expected=fields(target);
 if(actual.length!==expected.length||actual.some((s,i)=>s!==expected[i]))throw Error("fixture_pdf_fields_mismatch");
 return {sha256:digest(bytes),fileSize:bytes.length,fixtureFieldsVerified:true,liveDocumentContentVerified:false};
}
export async function stageSyntheticPolicies({requestId,targets,files,registerCopy,fault=null}){
 if(typeof requestId!=="string"||! /^[0-9a-f-]{36}$/iu.test(requestId)||!Array.isArray(targets)||![1,2].includes(targets.length)||!Array.isArray(files)||files.length!==targets.length)throw Error("invalid_fixture_manifest");
 const first=targets[0];
 for(let i=0;i<targets.length;i++){
  const t=targets[i];
  if(!valid(t)||t.fullName!==first.fullName||t.documentId!==first.documentId||t.originalNationality!==first.originalNationality||t.startDate!==(i?targets[i-1].endDate:first.startDate)||t.endDate!==coverageAnniversary(first.startDate,i+1))throw Error("invalid_fixture_periods");
 }
 // Validate every annual file before staging any bytes.
 const checks=await Promise.all(files.map((bytes,i)=>verifySyntheticPolicyPdf(bytes,targets[i])));
 if(new Set(checks.map(x=>x.sha256)).size!==checks.length)throw Error("duplicate_fixture_pdf");
 const privateStorage=new Map(),docs=[];
 for(let i=0;i<files.length;i++){
  const yr=i+1,pendingPath="pending/if-auto/"+requestId+"/"+yr+".pdf",finalPath=requestId+"/insurance_policy/year_"+yr+"/"+yr+".pdf";
  privateStorage.set(pendingPath,Buffer.from(files[i]));
  await registerCopy(pendingPath,finalPath,requestId);
  if(fault==="second_copy_failure"&&yr===2)throw Error("fixture_copy_failed");
  privateStorage.set(finalPath,Buffer.from(privateStorage.get(pendingPath)));
  if(fault==="corrupt_copy"&&yr===1)privateStorage.get(finalPath)[0]=0;
  const verified=await verifySyntheticPolicyPdf(privateStorage.get(finalPath),targets[i]);
  if(verified.sha256!==checks[i].sha256||verified.fileSize!==checks[i].fileSize)throw Error("fixture_copy_integrity");
  docs.push({policyYear:yr,pendingPath,finalPath,originalFileName:"shared-policy-reference.pdf",mimeType:"application/pdf",fileSize:verified.fileSize});
 }
 return {docs,storedCount:docs.length,fixtureFieldsVerified:true,storage:"private_memory_fixture",liveDocumentContentVerified:false,uploadedToRealStorage:false};
}
