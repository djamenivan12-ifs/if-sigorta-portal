import test from "node:test";
import assert from "node:assert/strict";
import {inspectPolicyText,validReviewTarget,extractLocalPdf} from "./policy-text-review.mjs";
const expected={policyNumber:"1234567890123",fullName:"TEST EXEMPLE",startDate:"2027-01-01",endDate:"2028-01-01"};
const sample="Police: 1234567890123\nAssure: TEST EXEMPLE\n01.01.2027 - 01.01.2028";
test("presence on one page is preliminary, never contract validation",()=>{
 const out=inspectPolicyText([sample],expected);
 assert.equal(out.status,"expected_values_present");
 assert.equal(out.documentContentVerified,false);
 assert(!JSON.stringify(out).includes(expected.fullName));
 assert(!JSON.stringify(out).includes(expected.policyNumber));
});
test("reject partial numbers, names, missing dates, separate pages and invalid targets",()=>{
 assert.equal(inspectPolicyText([sample.replace(expected.policyNumber,"9"+expected.policyNumber)],expected).checks.policyNumber,false);
 assert.equal(inspectPolicyText([sample.replace(expected.fullName,expected.fullName+"S")],expected).checks.insuredName,false);
 assert.equal(inspectPolicyText([sample.replace("01.01.2028","01.01.2029")],expected).status,"manual_review_required");
 assert.equal(inspectPolicyText(["1234567890123 TEST EXEMPLE","01.01.2027 01.01.2028"],expected).status,"manual_review_required");
 assert.equal(inspectPolicyText([""],expected).status,"no_extractable_text");
 assert.equal(validReviewTarget({...expected,endDate:"2028-02-30"}),false);
});
test("pinned parser extracts text from a real synthetic PDF structure",async()=>{
 const stream="BT /F1 12 Tf 50 750 Td (1234567890123 TEST EXEMPLE 01.01.2027 01.01.2028) Tj ET";
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+Buffer.byteLength(stream)+" >>\nstream\n"+stream+"\nendstream"];
 let pdf="%PDF-1.4\n";const offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}
 const xref=Buffer.byteLength(pdf);
 pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
 const pages=await extractLocalPdf(Buffer.from(pdf));
 assert.equal(inspectPolicyText(pages,expected).status,"expected_values_present");
});
