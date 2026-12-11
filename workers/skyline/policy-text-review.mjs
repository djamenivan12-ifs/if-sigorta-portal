import {readFile,stat} from "node:fs/promises";
import {validPolicyTarget} from "./history-match.mjs";
import {hasPdfEnvelope} from "./history-download.mjs";
const MAX=10*1024*1024;
const norm=v=>String(v??"").normalize("NFC").toLocaleUpperCase("tr").replace(/\s+/gu," ").trim();
function validDate(s){
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(s))return false;
 const d=new Date(s+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
export function validReviewTarget(t){return validPolicyTarget(t)&&validDate(t.endDate)&&t.endDate>t.startDate;}
export function dateVariants(iso){
 const [y,m,d]=iso.split("-");
 return [iso,d+"."+m+"."+y,d+"-"+m+"-"+y,d+"/"+m+"/"+y];
}
function containsExact(text,value){
 const escaped=norm(value).replace(/[.*+?^$\x7B\x7D()|[\]\\]/g,"\\$&");
 return new RegExp("(?<![\\p{L}\\p{N}/-])"+escaped+"(?![\\p{L}\\p{N}/-])","u").test(text);
}
export function inspectPolicyText(pages,target){
 const base={mode:"local_pdf_text_preview",documentContentVerified:false,uploadedToIfSigorta:false,purchasePerformed:false};
 if(!validReviewTarget(target))return {...base,status:"invalid_local_target"};
 if(!Array.isArray(pages)||!pages.length||pages.length>40||pages.some(p=>typeof p!=="string")||pages.reduce((n,p)=>n+p.length,0)>500000)return {...base,status:"unsupported_text"};
 const perPage=pages.map(raw=>{
  const s=norm(raw);
  return {policyNumber:containsExact(s,target.policyNumber),insuredName:containsExact(s,target.fullName),startDate:dateVariants(target.startDate).some(v=>containsExact(s,v)),endDate:dateVariants(target.endDate).some(v=>containsExact(s,v))};
 });
 const checks=Object.fromEntries(["policyNumber","insuredName","startDate","endDate"].map(k=>[k,perPage.some(p=>p[k])]));
 const allOnSamePage=perPage.some(p=>Object.values(p).every(Boolean));
 const textAvailable=pages.some(s=>s.trim().length>0);
 return {...base,status:!textAvailable?"no_extractable_text":allOnSamePage?"expected_values_present":"manual_review_required",pageCount:pages.length,textAvailable,checks,allOnSamePage};
}
export async function extractLocalPdf(bytes){
 if(!hasPdfEnvelope(bytes))throw Error("invalid_pdf_envelope");
 const {getDocument}=await import("pdfjs-dist/legacy/build/pdf.mjs");
 const task=getDocument({data:new Uint8Array(bytes),isEvalSupported:false,disableFontFace:true,useSystemFonts:false,useWorkerFetch:false,stopAtErrors:true,verbosity:0});
 try{
  const pdf=await task.promise;
  if(pdf.numPages<1||pdf.numPages>40)throw Error("unsupported_page_count");
  const pages=[];
  let total=0;
  for(let n=1;n<=pdf.numPages;n++){
   const page=await pdf.getPage(n);
   const content=await page.getTextContent();
   const text=content.items.map(item=>typeof item.str==="string"?item.str+(item.hasEOL?"\n":" "):"").join("");
   total+=text.length;
   if(total>500000)throw Error("unsupported_text_size");
   pages.push(text);
   page.cleanup();
  }
  return pages;
 }finally{await task.destroy();}
}
export async function reviewDownloadedPdf(filename,target){
 const base={mode:"local_pdf_text_preview",documentContentVerified:false,uploadedToIfSigorta:false,purchasePerformed:false};
 if(!validReviewTarget(target))return {...base,status:"invalid_local_target"};
 if(typeof filename!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/iu.test(filename))return {...base,status:"invalid_local_filename"};
 try{
  const url=new URL("./test-results/policy-downloads/"+filename,import.meta.url);
  const info=await stat(url);
  if(!info.isFile()||info.size<16||info.size>MAX)return {...base,status:"invalid_file_size"};
  const bytes=await readFile(url);
  return inspectPolicyText(await extractLocalPdf(bytes),target);
 }catch{return {...base,status:"pdf_read_or_parse_failed"};}
}
