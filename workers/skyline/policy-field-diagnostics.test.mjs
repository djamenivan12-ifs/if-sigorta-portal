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

test("identity and nationality candidates require exact label values, never authorize finalization",()=>{const target={...t,documentId:"TEST12345",originalNationality:"Kamerun"};const r=inspectFieldCandidates(["Sigortalı Pasaport No: TEST12345\nSigortalı Uyruğu: Kamerun\nSigortalı Adı Soyadı: TEST EXEMPLE"],target);const f=r.candidatePages[0].fields;assert.equal(f.documentId.sameLine,1);assert.equal(f.originalNationality.sameLine,1);assert.equal(f.insuredName.sameLine,1);assert.equal(f.insuredName.unresolved,0);assert.equal(r.documentContentVerified,false);assert(!JSON.stringify(r).includes(target.documentId));assert(!JSON.stringify(r).includes(target.originalNationality));const wrong=inspectFieldCandidates(["Pasaport No: OTHER123\nNOT: TEST12345\nUyruğu: Fransa"],target).candidatePages[0].fields;assert.equal(wrong.documentId.sameLine,0);assert.equal(wrong.documentId.unresolved,1);assert.equal(wrong.originalNationality.sameLine,0);assert.equal(inspectFieldCandidates([""],{...target,documentId:"bad/value"}).status,"invalid_local_target")});

test("masked identity presentation is diagnostic only and never a full match",()=>{
 const target={...t,documentId:"ZX12345678",originalNationality:"Kamerun"};
 const r=inspectFieldCandidates(["Poliçe No: 1234567890123\nSigortalı Adı Soyadı: TEST EXEMPLE\nBaşlangıç Tarihi: 01.01.2027\nBitiş Tarihi: 01.01.2028\nPasaport No: ZX*******\nUyruğu: Kamerun"],target);
 assert.deepEqual(r.candidatePages[0].fields.documentId.maskedPresentation,{detected:1,prefixCompatible:1,prefixIncompatible:0,fullIdentityVerified:false});
 assert.equal(r.checks.documentId,false);assert.equal(r.allOnSamePage,false);assert.equal(r.documentContentVerified,false);
 assert.equal(r.candidatePages[0].fields.documentId.unresolved,1);
 assert(!JSON.stringify(r).includes("ZX*******"));assert(!JSON.stringify(r).includes(target.documentId));
 const wrong=inspectFieldCandidates(["Pasaport No\nXY*******"],target).candidatePages[0].fields.documentId;
 assert.equal(wrong.maskedPresentation.prefixIncompatible,1);
 const incidental=inspectFieldCandidates(["Pasaport No: ZX******* OTHER"],target).candidatePages[0].fields.documentId;
 assert.equal(incidental.maskedPresentation.detected,0);
});
