import {readFile,lstat} from "node:fs/promises";
import {validPolicyTarget} from "./history-match.mjs";
import {hasPdfEnvelope} from "./history-download.mjs";
const MAX=10*1024*1024;
const norm=v=>String(v??"").normalize("NFC").toLocaleUpperCase("tr").replace(/\s+/gu," ").trim();
function validDate(s){
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(s))return false;
 const d=new Date(s+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
export function validReviewTarget(t){return validPolicyTarget(t)&&validDate(t.endDate)&&t.endDate>t.startDate&&(t.documentId===undefined||typeof t.documentId==="string"&&/^[A-Za-z0-9]{3,40}$/u.test(t.documentId))&&(t.originalNationality===undefined||typeof t.originalNationality==="string"&&/^[\p{L}\p{M} .’-]{2,100}$/u.test(t.originalNationality)&&t.originalNationality.trim().length>=2);}
export function dateVariants(iso){
 const [y,m,d]=iso.split("-");
 return [iso,d+"."+m+"."+y,d+"-"+m+"-"+y,d+"/"+m+"/"+y];
}
function containsExact(text,value,canonical=norm){
 const escaped=canonical(value).replace(/[.*+?^$\x7B\x7D()|[\]\\]/g,"\\$&");
 return new RegExp("(?<![\\p{L}\\p{N}/-])"+escaped+"(?![\\p{L}\\p{N}/-])","u").test(text);
}
export function inspectPolicyText(pages,target){
 const base={mode:"local_pdf_text_preview",documentContentVerified:false,uploadedToIfSigorta:false,purchasePerformed:false};
 if(!validReviewTarget(target))return {...base,status:"invalid_local_target"};
 if(!Array.isArray(pages)||!pages.length||pages.length>40||pages.some(p=>typeof p!=="string")||pages.reduce((n,p)=>n+p.length,0)>500000)return {...base,status:"unsupported_text"};
 const perPage=pages.map(raw=>{
  const s=norm(raw);
  return {policyNumber:containsExact(s,target.policyNumber),insuredName:containsExact(s,target.fullName),startDate:dateVariants(target.startDate).some(v=>containsExact(s,v)),endDate:dateVariants(target.endDate).some(v=>containsExact(s,v)),...(target.documentId!==undefined?{documentId:containsExact(raw.normalize("NFC").toUpperCase().replace(/\s+/gu," ").trim(),target.documentId,v=>String(v).toUpperCase())}:{}),...(target.originalNationality!==undefined?{originalNationality:containsExact(s,target.originalNationality)}:{})};
 });
 const checks=Object.fromEntries(Object.keys(perPage[0]).map(k=>[k,perPage.some(p=>p[k])]));
 const allOnSamePage=perPage.some(p=>Object.values(p).every(Boolean));
 const textAvailable=pages.some(s=>s.trim().length>0);
 return {...base,status:!textAvailable?"no_extractable_text":allOnSamePage?"expected_values_present":"manual_review_required",pageCount:pages.length,textAvailable,checks,allOnSamePage};
}
// Candidate field labels only; the provider PDF template is not yet verified.
// No extracted values, arbitrary text, document names or coordinates are logged.
const fieldLabels={
 policyNumber:["POLİÇE NO","POLİÇE NUMARASI","POLİÇE NO / YENİLEME NO"],
 insuredName:["SİGORTALI ADI SOYADI","SİGORTALI ADI / SOYADI","SİGORTALININ ADI SOYADI","SİGORTALI AD SOYAD","SİGORTALI","SİGORTALI ADI"],
 startDate:["POLİÇE BAŞLANGIÇ TARİHİ","POLİÇE BAŞLANGIÇ","SİGORTA BAŞLANGIÇ TARİHİ","BAŞLANGIÇ TARİHİ","BAŞLANGIÇ"],
 endDate:["POLİÇE BİTİŞ TARİHİ","POLİÇE BİTİŞ","SİGORTA BİTİŞ TARİHİ","BİTİŞ TARİHİ","BİTİŞ"]
};
const additionalLabels={documentId:["SİGORTALI PASAPORT NO","SİGORTALININ PASAPORT NUMARASI","SİGORTALI KİMLİK NO","SİGORTALI YABANCI KİMLİK NO","PASAPORT NO","PASAPORT NUMARASI","YABANCI KİMLİK NO"],originalNationality:["SİGORTALI UYRUĞU","SİGORTALININ UYRUĞU","SİGORTALI MİLLİYETİ","UYRUĞU","UYRUK"]};
const rangeLabels=["POLİÇE SÜRESİ","SİGORTA SÜRESİ","SİGORTA DÖNEMİ","POLİÇE DÖNEMİ","BAŞLANGIÇ / BİTİŞ TARİHİ"];
function labelAtStart(line,label){
 if(line===label)return "";
 if(!line.startsWith(label))return null;
 const suffix=line.slice(label.length);
 if(!/^[\s:]/u.test(suffix))return null;
 return suffix.replace(/^\s*:?\s*/u,"");
}
export function inspectFieldCandidates(pages,target){
 const presence=inspectPolicyText(pages,target);
 if(!presence.checks)return presence;
 const expected={
  policyNumber:[target.policyNumber],insuredName:[target.fullName],
  startDate:dateVariants(target.startDate),endDate:dateVariants(target.endDate)
 };
 const activeLabels={...fieldLabels};
 for(const key of Object.keys(additionalLabels))if(target[key]!==undefined){expected[key]=[target[key]];activeLabels[key]=additionalLabels[key];}
 // Resolve the most specific label across all categories, not just within
 // one field. "SİGORTALI PASAPORT NO" must not be counted as a name label.
 const knownLabels=Object.entries({...fieldLabels,...additionalLabels}).flatMap(([key,labels])=>labels.map(label=>({key,label}))).sort((a,b)=>b.label.length-a.label.length);
 const byPage=[];
 for(let i=0;i<pages.length;i++){
  const lines=pages[i].split(/\r?\n/u).map(norm).filter(Boolean);
  const fields={};
  for(const [key,labels] of Object.entries(activeLabels)){
   const candidates=[];
   for(let n=0;n<lines.length;n++){
    for(const label of [...labels].sort((a,b)=>b.length-a.length)){
     const winner=knownLabels.find(c=>labelAtStart(lines[n],c.label)!==null);
     if(winner?.key!==key||winner.label!==label)continue;
     const suffix=labelAtStart(lines[n],label);
     const values=expected[key].map(norm);
     const inline=values.includes(suffix);
     const next=!suffix&&values.includes(lines[n+1]);
     // A known label alone, or a line with extra material, is NOT a match.
     // Masking is a presentation detail, never an exact identity match.
     // Only consider an entire value directly adjacent to the recognized label.
     const masked=key==="documentId" ? /^([A-Z0-9]{2,39})\s*(\*{2,40})$/u.exec(suffix||lines[n+1]||"") : null;
     const prefixCompatible=masked ? target.documentId.toUpperCase().startsWith(masked[1])&&target.documentId.length>masked[1].length : false;
     candidates.push({label,match:inline?"same_line":next?"next_line":"unresolved",masked:!!masked,prefixCompatible});
     break; // longest recognized label only; never count its shorter prefix twice
    }
   }
   fields[key]={recognizedLabels:[...new Set(candidates.map(c=>c.label))],sameLine:candidates.filter(c=>c.match==="same_line").length,nextLine:candidates.filter(c=>c.match==="next_line").length,unresolved:candidates.filter(c=>c.match==="unresolved").length};
   if(key==="documentId")fields[key].maskedPresentation={detected:candidates.filter(c=>c.masked).length,prefixCompatible:candidates.filter(c=>c.masked&&c.prefixCompatible).length,prefixIncompatible:candidates.filter(c=>c.masked&&!c.prefixCompatible).length,fullIdentityVerified:false};
  }
  const ranges=[];
  const validRanges=new Set(dateVariants(target.startDate).flatMap(a=>dateVariants(target.endDate).flatMap(b=>[" - "," – "," / "," İLE "].map(sep=>norm(a+sep+b)))));
  for(let n=0;n<lines.length;n++){
   for(const label of rangeLabels){
    const suffix=labelAtStart(lines[n],label);
    if(suffix===null)continue;
    ranges.push({label,match:validRanges.has(suffix)?"same_line":!suffix&&validRanges.has(lines[n+1])?"next_line":"unresolved"});
   }
  }
  const range={recognizedLabels:[...new Set(ranges.map(c=>c.label))],sameLine:ranges.filter(c=>c.match==="same_line").length,nextLine:ranges.filter(c=>c.match==="next_line").length,unresolved:ranges.filter(c=>c.match==="unresolved").length};
  if(Object.values(fields).some(f=>f.recognizedLabels.length)||range.recognizedLabels.length)byPage.push({page:i+1,fields,range});
 }
 return {...presence,mode:"local_pdf_field_diagnostics",status:"field_diagnostics_only",candidatePages:byPage,documentContentVerified:false};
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
export async function reviewDownloadedPdf(filename,target,{fields=false}={}){
 const base={mode:"local_pdf_text_preview",documentContentVerified:false,uploadedToIfSigorta:false,purchasePerformed:false};
 if(!validReviewTarget(target))return {...base,status:"invalid_local_target"};
 if(typeof filename!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/iu.test(filename))return {...base,status:"invalid_local_filename"};
 try{
  const url=new URL("./test-results/policy-downloads/"+filename,import.meta.url);
  const info=await lstat(url);
  if(!info.isFile()||info.isSymbolicLink()||info.size<16||info.size>MAX)return {...base,status:"invalid_file_size"};
  const bytes=await readFile(url);
  if(bytes.length<16||bytes.length>MAX)return {...base,status:"invalid_file_size"};
  const pages=await extractLocalPdf(bytes);
  return fields?inspectFieldCandidates(pages,target):inspectPolicyText(pages,target);
 }catch{return {...base,status:"pdf_read_or_parse_failed"};}
}
