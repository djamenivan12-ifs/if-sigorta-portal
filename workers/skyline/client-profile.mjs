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
const same=(field,a,b)=>field==="birthDate"?clean(a)===clean(b):canonical(a)===canonical(b);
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
 if(!profile||identityFields.some(k=>!clean(profile[k])||!same(k,profile[k],expected[k])))throw Error("Skyline identity mismatch");
 // Compare address conservatively: only whitespace/case normalization, never fuzzy matching.
 const writes=addressFields.filter(k=>!same(k,profile[k],expected[k])).map(field=>({field,value:expected[field]}));
 // District depends on province: a province change requires setting district again.
 if(writes.some(w=>w.field==="province")&&!writes.some(w=>w.field==="district"))writes.splice(1,0,{field:"district",value:expected.district});
 return {mode:"existing",writes};
}
// IO must implement a verified provider lookup completion signal, not a fixed sleep.
// The selected document and all identity/address fields must be checked after edits.
export async function prepareClientForQuote(expected,io){
 const chosen=preferredIdentity(expected);
 await io.enterDocument(chosen.field,chosen.value);
 const lookup=await io.waitForLookup(chosen.field,chosen.value);
 const plan=planClientFields(expected,lookup);
 for(const {field,value} of plan.writes)await io.writeField(field,value);
 const final=await io.readProfile();
 if(!final||document(final[chosen.field])!==document(chosen.value)||
    [...identityFields,...addressFields].some(k=>!same(k,final[k],expected[k])))throw Error("Skyline final profile mismatch");
 return {mode:plan.mode,changedFields:plan.writes.map(w=>w.field)};
}
