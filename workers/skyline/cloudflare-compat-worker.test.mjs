import test from "node:test";
import assert from "node:assert/strict";
import {handle} from "./cloudflare-compat-worker.mjs";
const req=(path="/compat",token="test",method="POST")=>new Request("https://fixture.invalid"+path,{method,headers:token?{Authorization:"Bearer "+token}:{}});
const success={formRules:true,ambiguousFormBlocked:true,annualPairMatched:true,nativeDownloadsVerified:true,duplicatePeriodBlocked:true,syntheticOnly:true,networkAttempts:0};
function fixture(result=success,status=200,closeFails=false,session=true){
 let calls=0,closes=0;
 return {get calls(){return calls},get closes(){return closes},env:{TEST_TOKEN:"test",BROWSER:{script:async(code,options)=>{calls++;assert.equal(options.recording,false);assert.equal(options.library,"playwright");assert.equal(typeof code,"string");assert.ok(code.includes("createReadStream"));return Response.json({success:status===200,result},{status,headers:{...(session?{"cf-browser-session-id":"test-session"}:{}),"X-Browser-Ms-Used":"123"}})},closeSession:async(id)=>{assert.equal(id,"test-session");closes++;if(closeFails)throw Error("fixture");}}}};
}
test("unauthorized, GET and unknown route cannot launch",async()=>{const f=fixture();assert.equal((await handle(req("/compat",null),f.env)).status,401);assert.equal((await handle(req("/compat","test","GET"),f.env)).status,405);assert.equal((await handle(req("/else"),f.env)).status,404);assert.equal(f.calls,0)});
test("missing secret and binding fail closed",async()=>{const f=fixture();assert.equal((await handle(req(),{...f.env,TEST_TOKEN:""})).status,401);assert.equal((await handle(req(),{TEST_TOKEN:"test"})).status,503);assert.equal(f.calls,0)});
test("success returns allowlisted checks and measured time",async()=>{const f=fixture({...success,private:"never return"});const r=await handle(req(),f.env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:"passed",...success,browserMs:123});assert.equal(f.closes,1)});
test("unverified download, network attempt and absent session fail",async()=>{for(const f of [fixture({...success,nativeDownloadsVerified:false}),fixture({...success,networkAttempts:1}),fixture(success,200,false,false)])assert.equal((await handle(req(),f.env)).status,502)});
test("quota rejection closes existing session",async()=>{const f=fixture({},429);assert.equal((await handle(req(),f.env)).status,429);assert.equal(f.closes,1)});
test("session cleanup error blocks success",async()=>{const f=fixture(success,200,true);assert.equal((await handle(req(),f.env)).status,502)});
