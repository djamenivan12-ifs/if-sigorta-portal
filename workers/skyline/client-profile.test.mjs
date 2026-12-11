import test from "node:test";
import assert from "node:assert/strict";
import { preferredIdentity,planClientFields,prepareClientForQuote,isPrefilledCongo } from "./client-profile.mjs";
const client={passport:"TEST-P",kimlik:"TEST-K",birthDate:"2000-01-01",firstName:"TEST",lastName:"EXEMPLE",gender:"Erkek",nationality:"Kamerun",province:"Karabük",district:"Merkez",address:"TEST ADDRESS",kimlikExpirationDate:"2026-12-10",durationYears:2};
const found=(profile=client)=>({state:"found",field:"passport",document:"TEST-P",profile});
test("passport is preferred; Kimlik is used only when passport absent",()=>{
 assert.deepEqual(preferredIdentity(client),{field:"passport",value:"TEST-P"});
 assert.equal(preferredIdentity({...client,passport:" "}).field,"kimlik");
 assert.throws(()=>preferredIdentity({}));
});
test("existing matching customer preserves identity and always writes address",()=>{
 const fields=["province","district","address"];
 assert.deepEqual(planClientFields(client,found()).writes.map(x=>x.field),fields);
 assert.deepEqual(planClientFields(client,found({...client,address:"OLD"})).writes.map(x=>x.field),fields);
});
test("Congo prefilled stops existing lookup regardless of matching identity",()=>{
 for(const nationality of ["Congo","Demokratik Kongo","Kongo Cumhuriyeti","CG","CD","Congo-Brazzaville","Congo démocratique"]){
  assert.equal(isPrefilledCongo(nationality),true);
  assert.throws(()=>planClientFields({...client,nationality},found({...client,nationality})),{code:"SKYLINE_CONGO_PREFILLED"});
 }
 assert.equal(isPrefilledCongo("Kamerun"),false);
 assert.equal(planClientFields({...client,nationality:"Demokratik Kongo"},{state:"not_found",field:"passport",document:"TEST-P"}).mode,"new");
});
test("unknown result or identity discrepancy blocks writes",()=>{
 for(const lookup of [null,{state:"pending"},found({...client,birthDate:"2001-01-01"}),{...found(),document:"OTHER"},found({...client,nationality:"Other"}),{state:"not_found",field:"passport",document:"TEST-P",profile:client}])assert.throws(()=>planClientFields(client,lookup));
 assert.equal(planClientFields(client,{state:"not_found",field:"passport",document:"TEST-P"}).writes.length,8);
});
test("lookup workflow always writes address and period and verifies final profile",async()=>{
 const events=[];const current={...client,address:"OLD"};
 const io={enterDocument:async(f)=>events.push(f),waitForLookup:async()=>found(current),writeField:async(f,v)=>{events.push(f);current[f]=v;},readProfile:async()=>current};
 assert.deepEqual(await prepareClientForQuote(client,io),{mode:"existing",changedFields:["province","district","address","startDate","durationYears"]});
 assert.deepEqual(events,["passport","province","district","address","startDate","durationYears"]);
 await assert.rejects(()=>prepareClientForQuote(client,{...io,readProfile:async()=>({...current,firstName:"OTHER"})}));
});
test("prefilled Congo aborts before any address or coverage writes",async()=>{
 const events=[];
 await assert.rejects(()=>prepareClientForQuote({...client,nationality:"Demokratik Kongo"},{enterDocument:async()=>{},waitForLookup:async()=>found({...client,nationality:"Demokratik Kongo"}),writeField:async()=>events.push("write")}),{code:"SKYLINE_CONGO_PREFILLED"});
 assert.deepEqual(events,[]);
});
