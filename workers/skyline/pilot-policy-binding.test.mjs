import test from "node:test";
import assert from "node:assert/strict";
import {checkPolicyBinding,loadBoundPolicy} from "./pilot-policy-binding.mjs";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
const c={passport:"TEST123",kimlik:"",hasKimlik:false,kimlikExpirationDate:"",startDate:"2027-01-01",durationYears:1,birthDate:"2000-01-01",firstName:"SYNTHETIC",lastName:"TEST",gender:"Erkek",nationality:"Kamerun",province:"Karabük",district:"Merkez",address:"SYNTHETIC"};
const p={policyNumber:"FIXTURE-123",fullName:"SYNTHETIC TEST",startDate:"2027-01-01",endDate:"2028-01-01"};
test("old dossier with wrong name and period blocks before download",()=>{const r=checkPolicyBinding(c,{...p,fullName:"OTHER PERSON",startDate:"2026-01-01",endDate:"2027-01-01"});assert.deepEqual(r.issues,["insured_name_mismatch","coverage_period_mismatch"]);assert.equal(r.status,"blocked");assert.equal(r.providerContacted,false);assert.equal(r.downloadPerformed,false);assert(!JSON.stringify(r).includes("OTHER"))});
test("matching dossier is local consistency only; reverse name accepted",()=>{for(const fullName of ["SYNTHETIC TEST","TEST SYNTHETIC"]){const r=checkPolicyBinding(c,{...p,fullName});assert.equal(r.status,"local_dossier_matches");assert.equal(r.documentContentVerified,false);assert.equal(r.purchasePerformed,false)}});
test("wrong annual end, identity document or duration blocked",()=>{for(const t of [{...p,endDate:"2027-12-31"},{...p,documentId:"OTHER123"}])assert.equal(checkPolicyBinding(c,t).status,"blocked");assert.equal(checkPolicyBinding({...c,durationYears:2},p).status,"blocked")});
test("pair must correspond to original two-year dossier",()=>{const pair={durationYears:2,policies:[p,{...p,startDate:"2028-01-01",endDate:"2029-01-01"}]};assert.equal(checkPolicyBinding({...c,durationYears:2},pair,{pair:true}).status,"local_dossier_matches");assert.equal(checkPolicyBinding({...c,durationYears:2,firstName:"OTHER"},pair,{pair:true}).status,"blocked")});
test("local guard returns no targets on mismatch or malformed file",async()=>{const dir=await mkdtemp(join(tmpdir(),"if-auto-binding-"));try{const root=pathToFileURL(dir+"/");await writeFile(join(dir,"client.local.json"),JSON.stringify(c));await writeFile(join(dir,"selection.local.json"),JSON.stringify({mode:"simulation",approvedProducts:[{company:"GULF",product:"ECO"}],maxCents:34500,balanceCents:208172}));await writeFile(join(dir,"policy.local.json"),JSON.stringify({...p,fullName:"OTHER PERSON"}));let r=await loadBoundPolicy({root});assert.equal(r.report.status,"blocked");assert.equal(r.config,undefined);await writeFile(join(dir,"policy.local.json"),JSON.stringify(p));r=await loadBoundPolicy({root});assert.equal(r.report.status,"local_dossier_matches");assert.deepEqual(r.config,p)}finally{await rm(dir,{recursive:true,force:true})}});

test("local binding uses the passport actually submitted even for a Kimlik holder",()=>{
 const holder={...c,hasKimlik:true,kimlik:"11111111111",kimlikExpirationDate:c.startDate};
 assert.equal(checkPolicyBinding(holder,{...p,documentId:c.passport}).status,"local_dossier_matches");
 assert.equal(checkPolicyBinding(holder,{...p,documentId:holder.kimlik}).status,"blocked");
});
