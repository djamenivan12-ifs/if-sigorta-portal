import test from "node:test";
import assert from "node:assert/strict";
import { preferredIdentity,planClientFields,prepareClientForQuote } from "./client-profile.mjs";
const client={passport:"TEST-P",kimlik:"TEST-K",birthDate:"2000-01-01",firstName:"TEST",lastName:"EXEMPLE",gender:"Erkek",nationality:"Kamerun",province:"Karabük",district:"Merkez",address:"TEST ADDRESS"};
const found=(profile=client)=>({state:"found",field:"passport",document:"TEST-P",profile});
test("passport is preferred; Kimlik is used only when passport absent",()=>{
 assert.deepEqual(preferredIdentity(client),{field:"passport",value:"TEST-P"});
 assert.equal(preferredIdentity({...client,passport:" "}).field,"kimlik");
 assert.throws(()=>preferredIdentity({}));
});
test("existing matching customer preserves identity and unchanged address",()=>{
 assert.deepEqual(planClientFields(client,found()).writes,[]);
 const plan=planClientFields(client,found({...client,address:"OLD"}));
 assert.deepEqual(plan.writes,[{field:"address",value:client.address}]);
 assert.deepEqual(planClientFields(client,found({...client,province:"OTHER"})).writes.map(x=>x.field),["province","district"]);
});
test("unknown result or identity discrepancy blocks writes",()=>{
 for(const lookup of [null,{state:"pending"},found({...client,birthDate:"2001-01-01"}),{...found(),document:"OTHER"},found({...client,nationality:"Other"}),{state:"not_found",field:"passport",document:"TEST-P",profile:client}])assert.throws(()=>planClientFields(client,lookup));
 assert.equal(planClientFields(client,{state:"not_found",field:"passport",document:"TEST-P"}).writes.length,8);
});
test("lookup workflow writes only changed address and verifies final profile",async()=>{
 const events=[];const current={...client,address:"OLD"};
 const io={enterDocument:async(f)=>events.push(f),waitForLookup:async()=>found(current),writeField:async(f,v)=>{events.push(f);current[f]=v;},readProfile:async()=>current};
 assert.deepEqual(await prepareClientForQuote(client,io),{mode:"existing",changedFields:["address"]});
 assert.deepEqual(events,["passport","address"]);
 await assert.rejects(()=>prepareClientForQuote(client,{...io,readProfile:async()=>({...current,firstName:"OTHER"})}));
});
