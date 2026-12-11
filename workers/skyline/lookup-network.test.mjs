import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { observeLookupNetwork } from "./lookup-network.mjs";
test("observer reports only status and completion, not provider identifiers or data",()=>{
 const page=new EventEmitter();
 const r={url:()=>"https://skylinegroupsigorta.com/private/TESTSECRET?passport=TESTSECRET",resourceType:()=>"xhr",method:()=>"POST"};
 const p={url:()=>"https://skylinegroupsigorta.com/private/TESTSECRET",resourceType:()=>"fetch",method:()=>"POST"};
 const out=observeLookupNetwork(page);
 page.emit("request",r);page.emit("response",{request:()=>r,status:()=>200});page.emit("requestfinished",r);
 page.emit("request",p);page.emit("requestfailed",p);
 page.emit("request",{url:()=>"https://example.org/secret",resourceType:()=>"xhr",method:()=>"GET"});
 const result=out.stop();
 assert.deepEqual(result,{overflow:false,requests:[{group:1,method:"POST",type:"xhr",status:200,outcome:"finished"},{group:1,method:"POST",type:"fetch",status:null,outcome:"failed"}]});
 assert(!JSON.stringify(result).includes("TESTSECRET"));
 assert.equal(page.listenerCount("request"),0);
});
test("unfinished request is reported as pending, never as not found",()=>{
 const page=new EventEmitter();const out=observeLookupNetwork(page);
 page.emit("request",{url:()=>"https://skylinegroupsigorta.com/api/test",resourceType:()=>"fetch",method:()=>"GET"});
 assert.equal(out.stop().requests[0].outcome,"pending");
});
