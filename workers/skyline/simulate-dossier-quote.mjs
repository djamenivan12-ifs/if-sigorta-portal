import {isLocalDossierPayload} from "./dossier-payload.mjs";
import {prepareClientForQuote,preferredIdentity} from "./client-profile.mjs";
import {skylineNationality} from "./rules.mjs";
import {coverageAnniversary} from "./supervised-prepare.mjs";
import {simulateSelection} from "./simulate-selection.mjs";
import {PROTOCOL} from "./worker-status-contract.mjs";

// This module contains ONLY a memory fixture. No browser, network, provider
// credentials, disk files, or purchase callback. Never use for real issuance.
export async function simulateReservedDossierQuote(response,{scenario="new",fault=null,maxCents=100000,balanceCents=100000}={}){
 const base={environment:"synthetic_provider_memory",purchasePerformed:false,providerContacted:false,financialInputsVerified:false,providerMappingVerified:false,automaticFinalizationAllowed:false};
 const blocked=(reason)=>({...base,status:"blocked",reason});
 if(response?.protocol!==PROTOCOL||response.mode!=="local_test_dossier"||response.providerMappingVerified!==false||response.canPurchase!==false||response.canUpload!==false||!isLocalDossierPayload(response.dossier)||!["new","existing"].includes(scenario))return blocked("invalid_local_dossier_response");
 const original=response.dossier;
 let client,mapping;
 try{
  // These options and Congo approval belong to the synthetic fixture only.
  mapping=skylineNationality(original.originalNationality,{cm:"Kamerun"},true);
  client={...original,nationality:mapping.selection};
 }catch{return blocked("fixture_nationality_unmapped");}
 const expectedEnd=coverageAnniversary(client.startDate,client.durationYears);
 if(!expectedEnd)return blocked("ambiguous_coverage_anniversary");
 const identityKeys=["birthDate","firstName","lastName","gender","nationality"];
 const chosen=preferredIdentity(client);
 let profile={},entered=null,lookedUp=false,quotes=0;
 const writes=[];
 const io={
  enterDocument:async(field,value)=>{entered={field,value};profile[field]=value;},
  waitForLookup:async(field,value)=>{
   if(!entered||entered.field!==field||entered.value!==value)throw Error("fixture_document_mismatch");
   lookedUp=true;
   if(fault==="unresolved_lookup")return {state:"unresolved",field,document:value};
   if(scenario==="new")return {state:"not_found",field,document:value,profile:{}};
   for(const key of identityKeys)profile[key]=client[key];
   if(fault==="identity_mismatch")profile.lastName="OTHER FIXTURE";
   return {state:"found",field,document:value,profile:{...profile}};
  },
  writeField:async(field,value)=>{
   if(!lookedUp)throw Error("fixture_lookup_required");
   writes.push(field);profile[field]=value;
  },
  readProfile:async()=>({...profile,...(fault==="readback_mismatch"?{address:"OTHER FIXTURE"}:{})})
 };
 let prep;
 try{prep=await prepareClientForQuote(client,io);}catch{return blocked("preparation_rejected");}
 const endDate=coverageAnniversary(profile.startDate,profile.durationYears);
 const period={startDateVerified:profile.startDate===client.startDate,endDateVerified:endDate===expectedEnd&&fault!=="period_mismatch"};
 if(!period.startDateVerified||!period.endDateVerified)return blocked("period_mismatch");
 // Fixture pricing is illustrative only, not an actual tariff or credit quote.
 quotes++;
 const rankedOffers=[{row:1,company:"GULF",product:"ECO",cents:41400*client.durationYears,recognizedPurchaseControls:1},{row:2,company:"DEMİR",product:"ECO",cents:49800*client.durationYears,recognizedPurchaseControls:1}];
 if(fault==="unknown_cheaper_offer")rankedOffers.push({row:3,company:"SOMPO",product:null,cents:10000,recognizedPurchaseControls:1});
 const quote={quotePerformed:true,purchasePerformed:false,lowestObservedCents:Math.min(...rankedOffers.map(r=>r.cents)),rankedOffers,tables:[{rowCount:rankedOffers.length,rows:rankedOffers.map(r=>({row:r.row,cents:r.cents,valid:true}))}],offerStructure:[{truncated:false}]};
 const selected=simulateSelection(period,quote,{mode:"simulation",maxCents,balanceCents,approvedProducts:[{company:"GULF",product:"ECO"}]});
 if(selected.status!=="candidate_identified")return blocked(selected.reason);
 return {...base,status:"synthetic_quote_candidate",lookupMode:prep.mode,documentField:chosen.field,originalNationalityPreserved:mapping.original===original.originalNationality,requiresContractIdentityCheck:mapping.requiresContractIdentityCheck,identityFieldsPreserved:scenario==="existing"?identityKeys.every(k=>!writes.includes(k)):true,addressAndPeriodWritten:["province","district","address","startDate","durationYears"].every(k=>writes.includes(k)),durationYears:client.durationYears,coverageVerifiedInFixture:true,quoteCount:quotes,candidate:selected.candidate};
}
