import test from "node:test";
import assert from "node:assert/strict";
import release from "../src/release.ts";
import { canServe } from "../src/environment.ts";

const origin="https://ifsigorta.com";
const request=path=>new Request(origin+path);
const fixture=()=>({
  RELEASE_DB:{prepare:()=>({bind:host=>({first:async()=>host===origin?{enabled:1}:null})})},
  RELEASE_DOCUMENTS:{},AUTH_RATE_LIMIT_KEY:"a".repeat(64),
  ASSETS:{fetch:async()=>new Response("IF Sigorta")}
});
test("plain HTTP navigation upgrades only the canonical host without forwarding personal query fields",async()=>{
  for (const [path,next] of [["/","/"],["/suivi?code=if-100&phone=000","/suivi?code=IF-100"],
    ["/demande?code=IF-001","/demande"],["//example.invalid/","/"],["/admin?next=https://example.invalid","/admin"]]) {
    const r=await release.fetch(new Request("http://ifsigorta.com"+path),{});
    assert.equal(r.status,308);
    assert.equal(r.headers.get("location"),origin+next);
    assert.equal(r.headers.get("referrer-policy"),"no-referrer");
    assert.equal(r.headers.get("cache-control"),"no-store");
  }
  assert.equal((await release.fetch(new Request("http://ifsigorta.com/",{method:"HEAD"}),{})).status,308);
});
test("plain HTTP never serves APIs or replays submissions, and other hosts cannot redirect",async()=>{
  for(const [url,method,status] of [["http://ifsigorta.com/api/auth/session","GET",403],
    ["http://ifsigorta.com/","POST",403],["http://ifsigorta.com/api/requests","POST",403],
    ["http://ifsigorta.com.example.invalid/","GET",404],["http://ifsigorta.com:8080/","HEAD",404]]){
    const r=await release.fetch(new Request(url,{method}),fixture());
    assert.equal(r.status,status);
    assert.equal(r.headers.has("location"),false);
  }
});
test("the release rejects arbitrary hosts, missing bindings, disabled state and forged preview flags",async()=>{
  assert.equal(canServe({APP_ENV:"production",ENABLE_PREVIEW_AUTH:"true"}),false);
  assert.equal((await release.fetch(new Request("https://example.invalid/"),fixture())).status,404);
  for(const partial of [{AUTH_RATE_LIMIT_KEY:undefined},{RELEASE_DB:undefined},{RELEASE_DOCUMENTS:null},
      {RELEASE_DB:{prepare(){throw Error("missing release table");}}}]){
    for(const path of ["/","/app.js","/api/requests","/health"]){
      const r=await release.fetch(request(path),{...fixture(),...partial});
      assert.equal(r.status,503);assert.equal(r.headers.get("cache-control"),"no-store");
    }
  }
  assert.equal(await (await release.fetch(request("/"),fixture())).text(),"IF Sigorta");
});
test("old bookmarks preserve only validated references and discard phone numbers and arbitrary URLs",async()=>{
  for(const [path,next] of [["/demande/etape-1","/#request"],["/partenaire/connexion","/#staff"],
    ["/suivi?code=if-111&phone=5550000000","/?code=IF-111#tracking"],
    ["/suivi?demande=existante&country=90","/#tracking"],
    ["/suivi?code=https://example.invalid","/#tracking"]]){
    const response=await release.fetch(request(path),fixture());
    assert.equal(response.status,302);
    assert.equal(response.headers.get("location"),origin+next);
  }
});
