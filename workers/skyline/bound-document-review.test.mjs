import test from "node:test";
import assert from "node:assert/strict";
import {buildBoundReviewTarget,buildBoundPairReviewTargets,recoverIssuedPolicy} from "./bound-document-review.mjs";
import {inspectPolicyText} from "./policy-text-review.mjs";
const client={passport:"TEST123",kimlik:"",hasKimlik:false,kimlikExpirationDate:"",startDate:"2027-01-01",durationYears:1,firstName:"TEST",lastName:"PERSON",nationality:"Kamerun"};
const config={policyNumber:"TEST-123",fullName:"TEST PERSON",startDate:"2027-01-01",endDate:"2028-01-01"};
const bound={client,config};
const correlation={status:"visible_correlation_pending_independent_review",identityMatches:true,coverageMatches:true,matchedPolicyRows:1,matchedDebitRows:1,purchasePerformed:false,automaticFinalizationAllowed:false};
const file="test-results/policy-downloads/00000000-0000-0000-0000-000000000001.pdf";
const present={status:"field_diagnostics_only",checks:{policyNumber:true,insuredName:true,startDate:true,endDate:true,documentId:true,originalNationality:true},allOnSamePage:true};
test("actual dossier supplies ID and original nationality without trusting optional config",()=>{
 const t=buildBoundReviewTarget(client,{...config,originalNationality:"Other"});
 assert.equal(t.documentId,"TEST123");assert.equal(t.originalNationality,"Kamerun");
 assert.equal(buildBoundReviewTarget(client,{...config,fullName:"OTHER PERSON"}),null);
 const pair=buildBoundPairReviewTargets({...client,durationYears:2},{durationYears:2,policies:[config,{...config,startDate:"2028-01-01",endDate:"2029-01-01"}]});
 assert(pair.policies.every(t=>t.documentId==="TEST123"&&t.originalNationality==="Kamerun"));
});
test("six exact expected values must be present on one page",()=>{
 const t=buildBoundReviewTarget(client,config);
 const first="TEST-123 TEST PERSON 01.01.2027 01.01.2028";
 assert.equal(inspectPolicyText([first+" TEST123 Kamerun"],t).status,"expected_values_present");
 assert.equal(inspectPolicyText([first,"TEST123 Kamerun"],t).status,"manual_review_required");
 assert.equal(inspectPolicyText([first+" TEST123 Fransa"],t).checks.originalNationality,false);
 assert.equal(inspectPolicyText([first+" TEST1234 Kamerun"],t).checks.documentId,false);
});
test("cannot download when reports or binding fail",async()=>{
 let calls=0;const deps={download:async()=>{calls++;return {}}};
 assert.equal((await recoverIssuedPolicy(null,bound,{...correlation,identityMatches:false},async()=>"",deps)).status,"blocked");
 assert.equal((await recoverIssuedPolicy(null,{...bound,config:{...config,fullName:"WRONG"}},correlation,async()=>"",deps)).status,"blocked");
 assert.equal(calls,0);
});
test("single recovery uses exact download filename and never authorizes finalization",async()=>{
 let calls=0;
 const deps={download:async()=>({status:"downloaded_pending_content_review",localFile:file,downloadPerformed:true}),review:async(name,t)=>{calls++;assert.equal(name,file.split("/").at(-1));assert.equal(t.documentId,"TEST123");return present;}};
 const r=await recoverIssuedPolicy(null,bound,correlation,async()=>"",deps);
 assert.equal(r.status,"downloaded_pending_visual_and_financial_review");assert.equal(r.automaticFinalizationAllowed,false);assert.equal(r.debitVerified,false);assert.equal(calls,1);
 const bad=await recoverIssuedPolicy(null,bound,correlation,async()=>"",{...deps,review:async()=>({...present,checks:{...present.checks,documentId:false}})});
 assert.equal(bad.status,"blocked");assert.equal(bad.downloadPerformed,true);
});
