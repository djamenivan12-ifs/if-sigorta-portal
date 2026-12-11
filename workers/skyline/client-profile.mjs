import { resolveCoverageStart } from "./coverage-start.mjs";
// Pure rules for an authorized Skyline lookup. No provider traffic or personal-data logging.
const clean=v=>typeof v==="string"?v.trim():"";
const canonical=v=>clean(v).normalize("NFC").replace(/\s+/g," ").toLocaleUpperCase("tr");
const document=v=>clean(v).toUpperCase();
export function preferredIdentity(client){
 const passport=clean(client?.passport),kimlik=clean(client?.kimlik);
 if(passport)return {field:"passport",value:passport};
 if(kimlik)return {field:"kimlik",value:kimlik};
 throw Error("Missing identity document");
}
const identityFields=["birthDate","firstName","lastName","gender","nationality"];
const addressFields=["province","district","address"];
// Other Congo labels require review. The expected provider representation Demokratik Kongo is accepted by the normal identity comparison.
export function isPrefilledCongo(value){
 const key=clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replaceAll("ı","i").trim();
 if(canonical(value)===canonical("Demokratik Kongo"))return false;
 return /\b(?:congo|kongo|congolais|congolaise|congolese)\b/.test(key)||["cg","cd","cog","cod","rdc","drc"].includes(key);
}
function congoError(){
 const error=Error("Nationalité congolaise préremplie dans Skyline : vérification manuelle nécessaire.");
 error.code="SKYLINE_CONGO_PREFILLED";
 return error;
}
const same=(field,a,b)=>field==="birthDate"?clean(a)===clean(b):canonical(a)===canonical(b);
// Return field names only; never disclose expected or observed identity values.
export function identityMismatches(expected,profile){
 return identityFields.filter(k=>!clean(profile?.[k])||!same(k,profile[k],expected?.[k]));
}
export function planClientFields(expected,lookup){
 const chosen=preferredIdentity(expected);
 if([...identityFields,...addressFields].some(k=>!clean(expected[k])))throw Error("Incomplete client dossier");
 if(!lookup||!["found","not_found"].includes(lookup.state))throw Error("Skyline lookup unresolved");
 if(document(lookup.document)!==document(chosen.value)||lookup.field!==chosen.field)throw Error("Skyline lookup document mismatch");
 if(lookup.state==="not_found"){
  // A blank or partial response alone must never be interpreted as not_found.
  if(lookup.profile&&identityFields.some(k=>clean(lookup.profile[k])))throw Error("Unexpected prefilled identity");
  return {mode:"new",writes:[...identityFields,...addressFields].map(field=>({field,value:expected[field]}))};
 }
 const profile=lookup.profile;
 if(isPrefilledCongo(profile?.nationality))throw congoError();
 if(identityMismatches(expected,profile).length)throw Error("Skyline identity mismatch");
 // Always apply the current dossier address; province before dependent district.
 const writes=addressFields.map(field=>({field,value:expected[field]}));
 return {mode:"existing",writes};
}
// IO must implement a verified provider lookup completion signal, not a fixed sleep.
// The selected document and all identity/address fields must be checked after edits.
export async function prepareClientForQuote(expected,io){
 const chosen=preferredIdentity(expected);
 const startDate=resolveCoverageStart(expected);
 if(![1,2].includes(expected.durationYears))throw Error("Invalid coverage duration");
 await io.enterDocument(chosen.field,chosen.value);
 const lookup=await io.waitForLookup(chosen.field,chosen.value);
 const plan=planClientFields(expected,lookup);
 const writes=[...plan.writes,{field:"startDate",value:startDate},{field:"durationYears",value:expected.durationYears}];
 for(const {field,value} of writes)await io.writeField(field,value);
 const final=await io.readProfile();
 if(!final||document(final[chosen.field])!==document(chosen.value)||
    [...identityFields,...addressFields].some(k=>!same(k,final[k],expected[k]))||clean(final.startDate)!==startDate||final.durationYears!==expected.durationYears)throw Error("Skyline final profile mismatch");
 return {mode:plan.mode,changedFields:writes.map(w=>w.field)};
}
