import {mkdir,readFile,stat,writeFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {previewHistoryMatch,reviewHistoryRows} from "./history-match.mjs";
import {isHistoryUrl} from "./inspect-history.mjs";
const maxBytes=10*1024*1024;
// Envelope checks only: not a parser, signature verification or identity check.
export function hasPdfEnvelope(bytes){
 return Buffer.isBuffer(bytes)&&bytes.length>=16&&bytes.length<=maxBytes&&/^%PDF-\d\.\d(?:\r|\n)/.test(bytes.subarray(0,16).toString("ascii"))&&/%%EOF[\t\r\n ]*$/.test(bytes.subarray(-1024).toString("ascii"));
}
export async function downloadPolicyPreview(page,target,ask){
 const base={mode:"policy_download_preview",purchasePerformed:false,documentContentVerified:false,uploadedToIfSigorta:false};
 const blocked=(reason,extra={})=>({...base,status:"blocked",reason,downloadPerformed:false,...extra});
 const expected={policyNumber:target?.policyNumber,fullName:target?.fullName,startDate:target?.startDate};
 const match=await previewHistoryMatch(page,expected);
 if(match.status!=="exact_visible_match")return blocked(match.status);
 if(await ask("Police existante identifiée. Tapez TELECHARGER pour récupérer uniquement ce PDF, ou STOP. ")!=="TELECHARGER")return blocked("operator_cancelled");
 const fresh=await previewHistoryMatch(page,expected);
 if(fresh.status!=="exact_visible_match")return blocked("match_changed");
 const tables=page.locator("table:visible");
 if(await tables.count()!==1||!isHistoryUrl(page.url()))return blocked("history_changed");
 // Resolve the precise enabled download element in the same DOM evaluation
 // that revalidates the entire row; never click a positional row index.
 const handle=await tables.first().evaluateHandle(reviewHistoryRows,{...expected,selectVerifiedButton:true});
 let downloaded,attempted=false;
 try{
  const button=handle.asElement();
  if(!button||!isHistoryUrl(page.url()))return blocked("match_changed");
  attempted=true;
  [downloaded]=await Promise.all([page.waitForEvent("download",{timeout:20000}),button.click({timeout:5000})]);
  const path=await downloaded.path();
  if(!path)return blocked("download_unavailable",{downloadPerformed:true});
  const info=await stat(path);
  if(!info.isFile()||info.size>maxBytes||info.size<16)return blocked("invalid_file_size",{downloadPerformed:true});
  const bytes=await readFile(path);
  if(!hasPdfEnvelope(bytes))return blocked("invalid_pdf_envelope",{downloadPerformed:true});
  const id=randomUUID();
  const folder=new URL("./test-results/policy-downloads/",import.meta.url);
  await mkdir(folder,{recursive:true,mode:0o700});
  const name=id+".pdf";
  await writeFile(new URL(name,folder),bytes,{flag:"wx",mode:0o600});
  return {...base,status:"downloaded_pending_content_review",downloadPerformed:true,pdfEnvelopeVerified:true,bytes:bytes.length,localFile:"test-results/policy-downloads/"+name};
 }catch{
  return blocked("download_or_storage_failed",{downloadPerformed:downloaded?true:attempted?null:false});
 }finally{
  await handle.dispose().catch(()=>{});
  await downloaded?.delete().catch(()=>{});
 }
}
