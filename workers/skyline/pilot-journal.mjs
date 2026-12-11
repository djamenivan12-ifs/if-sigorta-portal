import {mkdir,open,readdir,readFile,lstat} from "node:fs/promises";
import {join} from "node:path";
// Preview-only journal. Never stores customer data, provider references,
// credentials, free-form text or authorization to purchase. One directory per
// active pilot. A crash, partial write or existing journal blocks a new run.
const stages=["started","form_verified","quote_verified","credit_preview_verified","stopped_before_purchase"];
const events=new Set([...stages,"blocked"]);
const name=i=>String(i).padStart(2,"0")+".json";
const record=(stage,index)=>({version:1,sequence:index,stage,purchaseAuthorized:false});
const safeResult=(status,stage=null)=>({status,stage,purchaseAuthorized:false,automaticRetryAllowed:false});
async function writeRecord(dir,index,stage){
 const handle=await open(join(dir,name(index)),"wx",0o600);
 try{await handle.writeFile(JSON.stringify(record(stage,index))+"\n","utf8");await handle.sync();}
 finally{await handle.close();}
}
export async function readPilotJournal(dir){
 try{
  const st=await lstat(dir);
  if(!st.isDirectory()||st.isSymbolicLink())return safeResult("manual_review_required");
  const files=(await readdir(dir)).sort();
  if(!files.length||files.length>stages.length+1)return safeResult("manual_review_required");
  let last=null;
  for(let i=0;i<files.length;i++){
   if(files[i]!==name(i))return safeResult("manual_review_required");
   const file=join(dir,files[i]),info=await lstat(file);
   if(!info.isFile()||info.isSymbolicLink()||info.size>256)return safeResult("manual_review_required");
   const r=JSON.parse(await readFile(file,"utf8"));
   if(!r||!events.has(r.stage)||JSON.stringify(r)!==JSON.stringify(record(r.stage,i)))return safeResult("manual_review_required");
   if(i===0&&r.stage!=="started")return safeResult("manual_review_required");
   if(r.stage==="blocked"){if(i!==files.length-1)return safeResult("manual_review_required");}
   else if(r.stage!==stages[i])return safeResult("manual_review_required");
   last=r.stage;
  }
  return safeResult(last==="stopped_before_purchase"?"preview_stopped":last==="blocked"?"blocked":"manual_review_required",last);
 }catch{return safeResult("manual_review_required");}
}
export async function beginPilotJournal(dir){
 // mkdir without recursive is exclusive. No process reuses a prior journal,
 // even after a clean stop. Operator must review and archive it out of band.
 await mkdir(dir,{mode:0o700});
 let next=0,closed=false,busy=false;
 const advance=async(stage)=>{
  if(closed||busy||!events.has(stage)||stage==="started"&&next!==0||stage==="blocked"&&next===0||stage!=="blocked"&&stages[next]!==stage)throw Error("pilot_transition_denied");
  busy=true;
  try{await writeRecord(dir,next,stage);next++;if(stage==="blocked"||stage==="stopped_before_purchase")closed=true;}
  catch{closed=true;throw Error("pilot_journal_write_failed");}
  finally{busy=false;}
 };
 await advance("started");
 return Object.freeze({advance});
}
// Only an observed-credit PREVIEW may end the pilot successfully. It is not
// a check of the actual IF Sigorta ledger or approval to buy.
export async function stopPilotAtPreview(journal,report,quote,preview){
 if(report?.startDateVerified!==true||report?.endDateVerified!==true||quote?.quotePerformed!==true||quote.purchasePerformed!==false||preview?.mode!=="observed_credit_preview"||preview.status!=="candidate_identified"||preview.purchasePerformed!==false||preview.financialInputsVerified!==false||preview.eligibilityVerified!==false||!Number.isSafeInteger(preview.candidate?.cents)||preview.candidate.cents<=0){
  await journal.advance("blocked");return safeResult("blocked","blocked");
 }
 await journal.advance("credit_preview_verified");
 await journal.advance("stopped_before_purchase");
 return safeResult("preview_stopped","stopped_before_purchase");
}
