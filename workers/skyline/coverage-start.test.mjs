import test from "node:test";
import assert from "node:assert/strict";
import { resolveCoverageStart } from "./coverage-start.mjs";
import { preferredIdentity } from "./client-profile.mjs";
const today="2026-12-11";
test("Kimlik expiry sets coverage even when passport is preferred",()=>{
 const client={passport:"TEST-P",kimlik:"TEST-K",hasKimlik:true,kimlikExpirationDate:"2027-05-20"};
 assert.equal(preferredIdentity(client).field,"passport");
 assert.equal(resolveCoverageStart(client,today),"2027-05-20");
 assert.equal(resolveCoverageStart({...client,passport:null},today),"2027-05-20");
 assert.equal(resolveCoverageStart({...client,kimlik:null},today),"2027-05-20");
});
test("passport-only uses requested date; expiry on today's date is accepted by the rule",()=>{
 assert.equal(resolveCoverageStart({passport:"TEST",hasKimlik:false,startDate:"2027-01-01"},today),"2027-01-01");
 assert.equal(resolveCoverageStart({hasKimlik:true,kimlikExpirationDate:today},today),today);
});
test("missing, impossible or conflicting Kimlik dates block preparation",()=>{
 for(const client of [{hasKimlik:true},{hasKimlik:true,kimlikExpirationDate:"2027-02-29"},{hasKimlik:true,kimlikExpirationDate:"2027-05-20",startDate:"2027-06-01"},{passport:"TEST",startDate:"2027-04-31"}])assert.throws(()=>resolveCoverageStart(client,today));
});
test("past Kimlik expiry is preserved, not shifted to today",()=>{
 assert.equal(resolveCoverageStart({passport:"TEST-P",kimlik:"TEST-K",kimlikExpirationDate:"2026-12-10"},today),"2026-12-10");
});
