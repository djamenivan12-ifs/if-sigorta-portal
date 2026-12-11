import {mkdir,lstat,open,readFile,readdir} from "node:fs/promises";
import {join} from "node:path";
import {reviewSyntheticFinancialIntent} from "./financial-intent-preview.mjs";
import {reconcileSyntheticDebit} from "./synthetic-debit-review.mjs";
import {reviewConfirmation} from "./confirmation-review.mjs";
// A deliberately closed synthetic exercise: no browser, network, callbacks,
// provider credentials, customer fields, or live transaction functionality.
const report=(status,reason)=>({mode:"synthetic_issuance_only",status,...(reason?{reason}:{}),purchasePerformed:false,providerContacted:false,authorizationGranted:false,automaticRetryAllowed:false});
const fixtureId=id=>typeof id==="string"&&/^TEST-[A-Z0-9]{8,32}$/u.test(id);
const fmt=c=>Math.floor(c/100)+","+String(c%100).padStart(2,"0")+" ₺";
function fixture(years,now){
 if(![1,2].includes(years)||!Number.isFinite(now))throw Error("invalid_fixture");
 const cost=41400*years,stamp=new Date(now).toISOString();
 const quote={environment:"synthetic_provider_memory",status:"synthetic_quote_candidate",purchasePerformed:false,providerContacted:false,financialInputsVerified:false,coverageVerifiedInFixture:true,durationYears:years,candidate:{company:"GULF",product:"ECO",cents:cost,paymentMode:"agency_credit"}};
 const account={environment:"isolated_accounting_fixture",companyCode:"skyline",durationYears:years,age:26,approvedProducts:[{company:"GULF",product:"ECO"}],rateCents:cost,clientPriceCents:65000*years,confirmedPaymentCents:65000*years,capCents:100000,ledgerCents:200000,providerCreditCents:208172,quoteObservedAt:stamp,creditObservedAt:stamp,unresolvedIntent:false};
 const expected={company:"GULF SİGORTA ECO",fullName:"TEST EXEMPLE",period:"01.01.2027 - 01.01."+(2027+years),premiumCents:69000*years,cents:cost};
 const message=["YSS poliçesi kesilecek","Şirket: "+expected.company,"Sigortalı: "+expected.fullName,"Dönem: "+expected.period,"Prim: "+fmt(expected.premiumCents),"TAHSİLAT: "+fmt(cost),"Ödeme: Bayi kredisinden"].join("\n");
 return {quote,account,expected,message,cost};
}
async function append(dir,name,value){
 const h=await open(join(dir,name),"wx",0o600);
 try{await h.writeFile(JSON.stringify(value)+"\n","utf8");await h.sync();}finally{await h.close();}
}
async function read(dir,name){
 const path=join(dir,name),s=await lstat(path);
 if(!s.isFile()||s.isSymbolicLink()||s.size>1024)throw Error("invalid_record");
 return JSON.parse(await readFile(path,"utf8"));
}
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const intent=(id,years,cost)=>({version:1,environment:"isolated_accounting_fixture",id,years,costCents:cost,state:"uncertain"});
const consumed=id=>({version:1,id,simulationOnly:true,consumed:true});
const debit=(id,f)=>({version:1,id,environment:"synthetic_provider_memory",creditBeforeCents:f.account.providerCreditCents,creditAfterCents:f.account.providerCreditCents-f.cost,debitCents:f.cost,debitReference:"TEST-DEBIT-"+id,referenceSource:"synthetic_debit_transaction"});
const matched=id=>({version:1,id,state:"synthetic_debit_matched"});
const dirFor=(root,id)=>join(root,id);
// No caller-supplied provider implementation or actual payment action.
// Fault injection simulates process death before/after the fixture debit.
export async function runSyntheticIssuance({root,id,years,now=Date.now(),fault="none"}={}){
 if(typeof root!=="string"||!root||!fixtureId(id)||![1,2].includes(years)||!["none","before_debit","after_debit","bad_confirmation"].includes(fault))return report("blocked","invalid_fixture");
 let dir;
 try{
  const f=fixture(years,now);
  const financial=reviewSyntheticFinancialIntent(f.quote,f.account,now);
  if(financial.status!=="synthetic_intent_ready")return report("blocked","financial_review_failed");
  const check=reviewConfirmation(fault==="bad_confirmation"?f.message.replace("TAHSİLAT: ","UNKNOWN: "):f.message,f.expected);
  if(check.status!=="matched_fixture")return report("blocked","confirmation_mismatch");
  const s=await lstat(root);if(!s.isDirectory()||s.isSymbolicLink())return report("blocked","invalid_fixture_directory");
  dir=dirFor(root,id);
  try{await mkdir(dir,{mode:0o700});}catch{return report("blocked","existing_or_unavailable_intent");}
  // Durable uncertain intent exists BEFORE the single-use simulated action.
  await append(dir,"01-intent.json",intent(id,years,f.cost));
  await append(dir,"02-consumed.json",consumed(id));
  if(fault==="before_debit")return report("manual_review_required","simulated_interruption");
  // Separate durable synthetic transaction evidence; exclusive write.
  await append(dir,"03-provider-debit.json",debit(id,f));
  if(fault==="after_debit")return report("manual_review_required","simulated_interruption");
  return await recoverSyntheticIssuance({root,id});
 }catch{return report(dir?"manual_review_required":"blocked","fixture_io_failure");}
}
// Recovery reads existing evidence only. It cannot create a debit or consume
// a new permit. Missing/changed evidence always leaves the intent locked.
export async function recoverSyntheticIssuance({root,id}={}){
 if(typeof root!=="string"||!root||!fixtureId(id))return report("blocked","invalid_fixture");
 try{
  const parent=await lstat(root),dir=dirFor(root,id),info=await lstat(dir);
  if(!parent.isDirectory()||parent.isSymbolicLink()||!info.isDirectory()||info.isSymbolicLink())throw Error("invalid_directory");
  const files=(await readdir(dir)).sort();
  if(!exact(files,["01-intent.json","02-consumed.json","03-provider-debit.json"])&&!exact(files,["01-intent.json","02-consumed.json","03-provider-debit.json","04-matched.json"]))throw Error("incomplete_evidence");
  const i=await read(dir,"01-intent.json"),f=fixture(i.years,0);
  if(!exact(i,intent(id,i.years,f.cost))||!exact(await read(dir,"02-consumed.json"),consumed(id)))throw Error("intent_mismatch");
  const evidence=await read(dir,"03-provider-debit.json");
  if(!exact(evidence,debit(id,f)))throw Error("debit_mismatch");
  const result=reconcileSyntheticDebit({environment:i.environment,state:i.state,companyCode:"skyline",costCents:i.costCents},f.expected,{...evidence,confirmationMessage:f.message,purchasePerformed:false,providerContacted:false});
  if(result.status!=="synthetic_debit_matched")throw Error("review_failed");
  try{await append(dir,"04-matched.json",matched(id));}
  catch(e){if(e.code!=="EEXIST"||!exact(await read(dir,"04-matched.json"),matched(id)))throw Error("invalid_recovery_marker");}
  return {...report("synthetic_debit_matched"),durationYears:i.years,costCents:i.costCents,independentFixtureDebitVerified:true};
 }catch{return report("manual_review_required","missing_or_inconsistent_evidence");}
}
