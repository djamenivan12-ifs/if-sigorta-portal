// Offline report from explicitly exported synthetic receipt JSONL.
// It does not retrieve logs, contact a provider or schedule delivery.
import {readFile,lstat} from "node:fs/promises";
import {summarizeSyntheticDay,localDay} from "./runtime-telemetry.mjs";
export function reportFromJsonl(raw,day){
 if(typeof raw!=="string"||raw.length>2_000_000||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)||localDay(Date.parse(day+"T12:00:00Z"))!==day)throw Error("invalid_report_input");
 const lines=raw.split(/\r?\n/).filter(x=>x.trim());
 if(lines.length>10000)throw Error("invalid_report_input");
 let rejectedLines=0;
 const receipts=[];
 for(const line of lines){
  if(line.length>4096){rejectedLines++;continue;}
  try{const v=JSON.parse(line);if(v?.event!=="if_auto_synthetic_receipt"||!v.receipt){rejectedLines++;continue;}receipts.push(v.receipt);}catch{rejectedLines++;}
 }
 const summary=summarizeSyntheticDay(receipts,day);
 // Never infer full coverage from log export, which may be sampled/truncated.
 return {...summary,rejectedLines,sourceCoverageVerified:false,accountQuotaVerified:false};
}
export async function readLocalReport(file,day){
 const info=await lstat(file);if(!info.isFile()||info.isSymbolicLink()||info.size>2_000_000)throw Error("invalid_report_input");
 return reportFromJsonl(await readFile(file,"utf8"),day);
}
