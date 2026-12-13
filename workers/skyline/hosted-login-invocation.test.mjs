import test from "node:test";
import assert from "node:assert/strict";
import {checkHostedInvocation,blockedInvocation,sanitizeInvocationReceipt} from "./hosted-login-invocation.mjs";
const token="a".repeat(64);
const env={IF_AUTO_HOSTED_LOGIN_MODE:"login-only",IF_AUTO_PROVIDER_LOGIN_APPROVED:"1",IF_AUTO_HOSTED_LOGIN_BUDGET_APPROVED:"1",LOGIN_INVOCATION_TOKEN:token};
test("all three gates and exact dedicated token are required",()=>{assert.equal(checkHostedInvocation(env,token),null);for(const key of ["IF_AUTO_HOSTED_LOGIN_MODE","IF_AUTO_PROVIDER_LOGIN_APPROVED","IF_AUTO_HOSTED_LOGIN_BUDGET_APPROVED","LOGIN_INVOCATION_TOKEN"])assert.notEqual(checkHostedInvocation({...env,[key]:undefined},token),null);assert.equal(checkHostedInvocation(env,"b".repeat(64)),"invocation_not_authorized");});
test("receipt strips extras and refuses unsafe flags or inconsistent success",()=>{const r=blockedInvocation("permit_unavailable");assert.deepEqual(sanitizeInvocationReceipt({...r,secret:"private"}),r);assert.equal(sanitizeInvocationReceipt({...r,canPurchase:true}),null);assert.equal(sanitizeInvocationReceipt({...r,status:"passed"}),null);assert.equal(sanitizeInvocationReceipt({...r,reason:"private"}),null);});
