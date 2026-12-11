import test from "node:test";
import assert from "node:assert/strict";
import {validPolicyTarget} from "./history-match.mjs";
const target={policyNumber:"1234567890123",fullName:"TEST EXEMPLE",startDate:"2027-01-01"};
test("exact full policy reference and valid date required",()=>{
 assert.equal(validPolicyTarget(target),true);
 assert.equal(validPolicyTarget({...target,fullName:"A. TEST-EXEMPLE"}),true);
 for(const [label,p] of [
 ["truncated reference",{...target,policyNumber:"12345..."}],
 ["truncated name",{...target,fullName:"TEST..."}],
 ["unicode ellipsis",{...target,fullName:"TEST…"}],
 ["double dots",{...target,fullName:"TEST.."}],
 ["punctuation only",{...target,fullName:"--"}],
 ["impossible date",{...target,startDate:"2027-02-30"}],
 ["non-ISO date",{...target,startDate:"01-01-2027"}],
 ["empty reference",{...target,policyNumber:""}],
 ["empty name",{...target,fullName:""}],
 ["missing target",null]
 ])assert.equal(validPolicyTarget(p),false,label);
});
