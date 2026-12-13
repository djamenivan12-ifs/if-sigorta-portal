import test from "node:test";
import assert from "node:assert/strict";
import {isEmptyFixtureRequest} from "./cloudflare-login-fixture-request.mjs";
const url="https://fixture.invalid/fixture";
test("accepts null and empty streams, including explicit content-length zero",async()=>{
 for(const init of [{},{body:""},{body:"",headers:{"content-length":"0"}},{body:new ReadableStream({start(c){c.close();}}),duplex:"half"}]){
  assert.equal(await isEmptyFixtureRequest(new Request(url,{method:"POST",...init})),true);
 }
});
test("rejects nonempty and incorrectly declared payloads",async()=>{
 for(const init of [{body:"x"},{body:"x",headers:{"content-length":"0"}},{headers:{"content-length":"1"}},{body:"{}"},{headers:{"content-length":"00"}}]){
  assert.equal(await isEmptyFixtureRequest(new Request(url,{method:"POST",...init})),false);
 }
});
test("rejects already consumed streams",async()=>{const req=new Request(url,{method:"POST",body:""});await req.text();assert.equal(await isEmptyFixtureRequest(req),false);});
