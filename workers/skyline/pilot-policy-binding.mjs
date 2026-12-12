import {lstat,readFile} from "node:fs/promises";
import {loadPilotInputs} from "./pilot-preflight.mjs";
import {resolveCoverageStart} from "./coverage-start.mjs";
import {preferredIdentity} from "./client-profile.mjs";
import {coverageAnniversary} from "./supervised-prepare.mjs";
import {validReviewTarget} from "./policy-text-review.mjs";
import {validatePolicyPair} from "./policy-pair.mjs";

const norm=v=>String(v??"").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleUpperCase("tr");
const report=(issues)=>({status:issues.length?"blocked":"local_dossier_matches",issues,providerContacted:false,downloadPerformed:false,purchasePerformed:false,documentContentVerified:false});
// Local consistency only. The operator must independently verify the issued
// reference against the client. Never authorize an issue or upload here.
export function checkPolicyBinding(client,config,{pair=false}={}){
 const issues=[];
 let start;
 try{start=resolveCoverageStart(client);}catch{return report(["client_period"]);}
 if(client?.durationYears!==(pair?2:1))return report(["client_duration"]);
 if(!client.firstName?.trim()||!client.lastName?.trim())return report(["client_name"]);
 const targets=pair?config?.policies:[config];
 if(!Array.isArray(targets)||targets.length!==(pair?2:1)||!targets.every(validReviewTarget)||(pair&&!validatePolicyPair(config)))return report(["policy_schema_or_pair"]);
 const names=[norm(client.firstName+" "+client.lastName),norm(client.lastName+" "+client.firstName)];
 if(targets.some(p=>!names.includes(norm(p.fullName))))issues.push("insured_name_mismatch");
 if(targets[0].startDate!==start||targets.at(-1).endDate!==coverageAnniversary(start,client.durationYears)||(pair&&targets[0].endDate!==coverageAnniversary(start,1)))issues.push("coverage_period_mismatch");
 let expectedId;try{expectedId=preferredIdentity(client).value;}catch{return report(["client_document"]);}
 if(targets.some(p=>p.documentId!==undefined&&p.documentId.toUpperCase()!==expectedId.toUpperCase()))issues.push("document_id_mismatch");
 return report(issues);
}
export async function loadBoundPolicy({pair=false,root=new URL("./",import.meta.url)}={}){
 const inputs=await loadPilotInputs(root);
 if(inputs.report.status!=="inputs_valid")return {report:report(["client_or_selection_file_invalid"])};
 try{
  const url=new URL(pair?"policy-pair.local.json":"policy.local.json",root);
  const info=await lstat(url);
  if(!info.isFile()||info.isSymbolicLink()||info.size<1||info.size>16384)throw Error("invalid_file");
  const bytes=await readFile(url);
  if(bytes.length>16384)throw Error("invalid_file");
  const config=JSON.parse(bytes.toString("utf8"));
  const result=checkPolicyBinding(inputs.client,config,{pair});
  return result.status==="local_dossier_matches"?{report:result,config,client:inputs.client,limits:inputs.limits}:{report:result};
 }catch{return {report:report(["policy_file_invalid"])};}
}
