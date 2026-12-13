import test from "node:test";
import assert from "node:assert/strict";
import {operatorProbe} from "./cloudflare-login-operator.mjs";
const status={mode:"hosted_login_only_preview",hostedLoginEnabled:false,providerApproved:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false};
test("loopback status only, sanitized reply and never invokes run",async()=>{let reads=0;const env={LOGIN_PREVIEW:{status:async()=>{reads++;return {...status,secret:"never-return"};},run:async()=>{throw Error("must never run");}}};const r=await operatorProbe(new Request("http://127.0.0.1:8789/status"),env);assert.equal(r.status,200);const b=await r.json();assert.equal(b.status,"connected_closed");assert.equal(b.browserInvoked,false);assert.equal(b.secret,undefined);for(const req of [new Request("https://external.invalid/status"),new Request("http://localhost/status",{method:"POST"}),new Request("http://localhost/run"),new Request("http://localhost/status?x=1")])assert.equal((await operatorProbe(req,env)).status,404);assert.equal(reads,1);});
test("open flags, malformed replies and binding failures cannot pass",async()=>{for(const patch of [{hostedLoginEnabled:true},{providerApproved:true}]){const r=await operatorProbe(new Request("http://localhost/status"),{LOGIN_PREVIEW:{status:async()=>({...status,...patch})}});assert.equal(r.status,409);}assert.equal((await operatorProbe(new Request("http://localhost/status"),{LOGIN_PREVIEW:{status:async()=>({...status,canPurchase:true})}})).status,502);assert.equal((await operatorProbe(new Request("http://localhost/status"),{})).status,503);});

test("local invocation stays disabled and rejects browser or invalid token requests",async()=>{
 const env={LOGIN_PREVIEW:{run:async()=>{throw Error("must never run");}}};
 const request=(headers={})=>new Request("http://127.0.0.1:8789/run",{method:"POST",headers});
 assert.equal((await operatorProbe(request(),env)).status,403);
 const enabled={...env,IF_AUTO_LOCAL_LOGIN_RUN:"one-shot"};
 assert.equal((await operatorProbe(request({Origin:"http://localhost"}),enabled)).status,403);
 assert.equal((await operatorProbe(request(),enabled)).status,400);
});
test("one authorized local call, no repeat, only sanitized receipt",async()=>{
 let calls=0;const token="a".repeat(64);
 const env={IF_AUTO_LOCAL_LOGIN_RUN:"one-shot",LOGIN_PREVIEW:{run:async supplied=>{calls++;assert.equal(supplied,token);return {mode:"hosted_login_only_preview",status:"blocked",reason:"permit_unavailable",loginAttempted:false,authenticated:false,browserClosed:false,canClaim:false,canPurchase:false,canUpload:false,purchasePerformed:false,creditRequestPerformed:false,uploaded:false,automaticRetryAllowed:false,secret:"private"};}}};
 const request=()=>new Request("http://127.0.0.1:8789/run",{method:"POST",headers:{Authorization:"Bearer "+token}});
 const first=await operatorProbe(request(),env);assert.equal(first.status,409);assert.equal((await first.json()).secret,undefined);
 const second=await operatorProbe(request(),env);assert.equal(second.status,409);assert.equal((await second.json()).error,"local_attempt_already_used");assert.equal(calls,1);
});
