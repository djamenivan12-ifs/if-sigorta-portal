import test from "node:test";
import assert from "node:assert/strict";
import {authorizedLogin,selectors} from "./authorized-login.mjs";
function fixture({challenge=false,ambiguous=false,after="https://skylinegroupsigorta.com/",verified=true,throwClick=false}={}){
 let url="https://skylinegroupsigorta.com/login", clicks=0, fills=0;
 const field={count:async()=>1,isEditable:async()=>true,waitFor:async()=>{},fill:async()=>{fills++;}};
 const page={url:()=>url,locator:s=>s===selectors.challenge?{count:async()=>challenge?1:0}:s===selectors.username&&ambiguous?{...field,count:async()=>2}:s==='input[type="password"]:visible'?{count:async()=>0}:field,getByRole:()=>({count:async()=>1,isVisible:async()=>true,isEnabled:async()=>true,click:async()=>{clicks++;if(throwClick)throw Error("secret");url=after;}})};
 return {page,observeDashboard:async()=>verified,singlePage:()=>true,counts:()=>({clicks,fills})};
}
const credentials={username:"synthetic-user",password:"synthetic-password",authorized:true};
test("one normal login and verified dashboard; no credentials in receipt",async()=>{const f=fixture();const r=await authorizedLogin({...f,...credentials});assert.equal(r.status,"passed");assert.deepEqual(f.counts(),{clicks:1,fills:2});assert.equal(r.purchasePerformed,false);assert.equal(r.automaticRetryAllowed,false);assert.doesNotMatch(JSON.stringify(r),/synthetic-user|synthetic-password/);});
test("challenge and ambiguity block before credentials are entered",async()=>{for(const opts of [{challenge:true},{ambiguous:true}]){const f=fixture(opts);assert.equal((await authorizedLogin({...f,...credentials})).status,"blocked");assert.deepEqual(f.counts(),{clicks:0,fills:0});}});
test("explicit opt-in and exact same tab required",async()=>{for(const opts of [{authorized:false},{singlePage:()=>false}]){const f=fixture();assert.equal((await authorizedLogin({...f,...credentials,...opts})).status,"blocked");assert.deepEqual(f.counts(),{clicks:0,fills:0});}});
test("failed or uncertain login never retries",async()=>{for(const opts of [{verified:false},{after:"https://example.invalid/"},{throwClick:true}]){const f=fixture(opts);const r=await authorizedLogin({...f,...credentials});assert.equal(r.status,"blocked");assert.equal(r.loginAttempted,true);assert.equal(f.counts().clicks,1);assert.doesNotMatch(JSON.stringify(r),/secret/);}});
