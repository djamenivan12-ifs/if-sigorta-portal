import test from "node:test";
import assert from "node:assert/strict";
import {inspectFieldCandidates} from "./policy-text-review.mjs";
const t={policyNumber:"1234567890123",fullName:"TEST EXEMPLE",startDate:"2027-01-01",endDate:"2028-01-01"};
test("candidate labels are linked only to exact same or next line values",()=>{
 const report=inspectFieldCandidates(["Poliçe No: 1234567890123\nSigortalı Adı Soyadı\nTEST EXEMPLE\nBaşlangıç Tarihi: 01.01.2027\nBitiş Tarihi: 01.01.2028"],t);
 const f=report.candidatePages[0].fields;
 assert.equal(f.policyNumber.sameLine,1);assert.equal(f.insuredName.nextLine,1);
 assert.equal(f.startDate.sameLine,1);assert.equal(f.endDate.sameLine,1);
 assert.equal(report.documentContentVerified,false);
 assert(!JSON.stringify(report).includes(t.policyNumber));
 assert(!JSON.stringify(report).includes(t.fullName));
});
test("wrong field value and incidental text do not form exact candidates",()=>{
 const report=inspectFieldCandidates(["Poliçe No: 9999999999999\nNOT: 1234567890123\nSigortalı: OTHER NAME\nTEST EXEMPLE\nBaşlangıç Tarihi: 01.01.2027 01.01.2028"],t);
 const f=report.candidatePages[0].fields;
 assert.equal(f.policyNumber.sameLine,0);assert.equal(f.policyNumber.unresolved,1);
 assert.equal(f.insuredName.nextLine,0);assert.equal(f.startDate.sameLine,0);
 assert.equal(report.documentContentVerified,false);
});
test("candidate period range must contain both exact dates in order",()=>{
 const report=inspectFieldCandidates(["Poliçe Dönemi: 01.01.2027 - 01.01.2028"],t);
 assert.equal(report.candidatePages[0].range.sameLine,1);
 assert.equal(inspectFieldCandidates(["Poliçe Dönemi: 01.01.2028 - 01.01.2027"],t).candidatePages[0].range.sameLine,0);
});
