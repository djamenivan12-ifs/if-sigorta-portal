import test from "node:test";
import assert from "node:assert/strict";
import {mapDossierForLocalPreview,isLocalDossierPayload} from "./dossier-payload.mjs";
const geo={province:{id:1,name:"TEST PROVINCE"},district:{id:2,province_id:1,name:"TEST DISTRICT"},neighborhood:{id:3,district_id:2,name:"TEST QUARTER"}};
const snapshot={first_name:"TEST",last_name:"EXEMPLE",birth_date:"2000-01-01",gender:"female",nationality:"CG",province_id:1,district_id:2,neighborhood_id:3,street:"TEST STREET",building_number:"3",apartment_number:"2",whatsapp_number:"DO_NOT_EXPORT",father_name:"DO_NOT_EXPORT"};
const direct={source:"direct",passport_number:"TEST123",kimlik_number:null,has_kimlik:false,kimlik_expiration_date:null,insurance_start_date:"2027-01-01",insurance_duration_years:1,client_snapshot:snapshot};
test("direct snapshot uses validated geography and excludes unrelated personal fields",()=>{
 const payload=mapDossierForLocalPreview(direct,geo);
 assert(isLocalDossierPayload(payload));assert.equal(payload.originalNationality,"CG");assert.equal(payload.nationalityCode,"COG");assert.equal(payload.gender,"Kadın");assert.equal(payload.startDate,"2027-01-01");assert.equal(payload.address,"TEST QUARTER, TEST STREET, No: 3, Daire: 2");
 assert(!JSON.stringify(payload).includes("DO_NOT_EXPORT"));assert(!Object.hasOwn(payload,"nationality"));
});
test("passport preferred, Kimlik expiry remains start even if past, fallback only without passport",()=>{
 const partner={...direct,source:"partner",has_kimlik:true,kimlik_number:"99000000000",kimlik_expiration_date:"2025-01-01",insurance_start_date:null,insurance_duration_years:2,client_snapshot:{...snapshot,province_name:geo.province.name,district_name:geo.district.name,neighborhood_name:geo.neighborhood.name}};
 const first=mapDossierForLocalPreview(partner,geo);
 assert.equal(first.passport,"TEST123");assert.equal(first.kimlik,"");assert.equal(first.startDate,"2025-01-01");assert.equal(first.durationYears,2);
 const fallback=mapDossierForLocalPreview({...partner,passport_number:null},geo);assert.equal(fallback.passport,"");assert.equal(fallback.kimlik,"99000000000");assert(isLocalDossierPayload(fallback));
});
test("missing snapshot, conflicting dates, invalid duration or geography fail closed",()=>{
 for(const request of [{...direct,client_snapshot:null},{...direct,insurance_duration_years:3},{...direct,passport_number:""},{...direct,has_kimlik:true,kimlik_number:"99000000000",kimlik_expiration_date:"2026-01-01"},{...direct,client_snapshot:{...snapshot,province_name:"OTHER"}},{...direct,client_snapshot:{...snapshot,birth_date:"2000-02-30"}}])assert.throws(()=>mapDossierForLocalPreview(request,geo));
 assert.throws(()=>mapDossierForLocalPreview(direct,{...geo,district:{...geo.district,province_id:7}}));
 assert(!isLocalDossierPayload({...mapDossierForLocalPreview(direct,geo),extra:"bad"}));
});
