import {lstat,readFile} from "node:fs/promises";
import {resolveCoverageStart} from "./coverage-start.mjs";
// Local-only validation before opening a browser or creating a pilot journal.
// Return fixed field categories, never values, raw exceptions or identifiers.
const keys=["passport","kimlik","hasKimlik","kimlikExpirationDate","startDate","durationYears","birthDate","firstName","lastName","gender","nationality","province","district","address"];
const exactKeys=(obj,list)=>obj!==null&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).length===list.length&&list.every(k=>Object.hasOwn(obj,k));
const clean=(v,max)=>typeof v==="string"&&v===v.trim()&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v);
const date=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
export function validatePilotInputs(client,limits){
 const issues=[];
 if(!exactKeys(client,keys))issues.push("client_schema");
 else{
  // Current IF Sigorta submission routes require passport even for Kimlik holders.
  if(!clean(client.passport,40)||!/^[A-Z0-9]+$/i.test(client.passport))issues.push("passport");
  if(typeof client.hasKimlik!=="boolean"||typeof client.kimlik!=="string"||typeof client.kimlikExpirationDate!=="string"||typeof client.startDate!=="string"||(client.hasKimlik?(!/^\d{11}$/.test(client.kimlik)||!date(client.kimlikExpirationDate)):(client.kimlik!==""||client.kimlikExpirationDate!=="")))issues.push("kimlik");
  let start=null;try{start=resolveCoverageStart(client);}catch{issues.push("coverage_start");}
  if(![1,2].includes(client.durationYears))issues.push("duration");
  if(!date(client.birthDate)||!start||client.birthDate>=start)issues.push("birth_date");
  if(!["Erkek","Kadın"].includes(client.gender))issues.push("gender");
  if(!["firstName","lastName","nationality","province","district","address"].every(k=>clean(client[k],k==="address"?600:150)))issues.push("identity_or_address");
 }
 if(!exactKeys(limits,["mode","approvedProducts","maxCents","balanceCents"])||limits.mode!=="simulation"||!Number.isSafeInteger(limits.maxCents)||limits.maxCents<=0||!Number.isSafeInteger(limits.balanceCents)||limits.balanceCents<0||!Array.isArray(limits.approvedProducts)||!limits.approvedProducts.length||limits.approvedProducts.length>50||limits.approvedProducts.some(p=>!exactKeys(p,["company","product"])||!clean(p.company,150)||!clean(p.product,150))||new Set(limits.approvedProducts.map(p=>JSON.stringify([p.company,p.product]))).size!==limits.approvedProducts.length)issues.push("selection_limits");
 return {status:issues.length?"blocked":"inputs_valid",issues,purchaseAuthorized:false,providerContacted:false,financialInputsVerified:false};
}
async function localJson(url){
 const info=await lstat(url);
 if(!info.isFile()||info.isSymbolicLink()||info.size<=0||info.size>16384)throw Error("invalid_local_file");
 const bytes=await readFile(url);
 if(bytes.length>16384)throw Error("invalid_local_file");
 return JSON.parse(bytes.toString("utf8"));
}
export async function loadPilotInputs(root=new URL("./",import.meta.url)){
 let client,limits;
 try{client=await localJson(new URL("client.local.json",root));}catch{return {report:{status:"blocked",issues:["client_file"],purchaseAuthorized:false,providerContacted:false,financialInputsVerified:false}};}
 try{limits=await localJson(new URL("selection.local.json",root));}catch{return {report:{status:"blocked",issues:["selection_file"],purchaseAuthorized:false,providerContacted:false,financialInputsVerified:false}};}
 const report=validatePilotInputs(client,limits);
 return report.status==="inputs_valid"?{report,client,limits}:{report};
}
