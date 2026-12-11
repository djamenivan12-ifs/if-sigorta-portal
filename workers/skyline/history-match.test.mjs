import test from "node:test";
import assert from "node:assert/strict";
import {validPolicyTarget} from "./history-match.mjs";
const target={policyNumber:"1234567890123",fullName:"TEST EXEMPLE",startDate:"2027-01-01"};
test("exact full policy reference and valid date required",()=>{
 assert(validPolicyTarget(target));
 for(const p of [{...target,policyNumber:"12345..."},{...target,fullName:"TEST..."},{...target,startDate:"2027-02-30"},{...target,startDate:"01-01-2027"},{...target,policyNumber:""},{...target,fullName:""},null])assert(!validPolicyTarget(p));
});
