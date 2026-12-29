import {test} from "node:test";
import assert from "node:assert/strict";
import www from "../../www/index.mjs";
test("www only redirects safe page navigation to the fixed HTTPS site",()=>{
  for(const [source,path] of [
    ["/","/"],["/partenaire/connexion","/partenaire/connexion"],
    ["/suivi?code=if-123&phone=555","/suivi?code=IF-123"],
    ["//other.example/","/"],["/api/auth/session","/"],["/activation?code=private","/activation"]
  ]){
    const result=www.fetch(new Request("http://www.ifsigorta.com"+source));
    assert.equal(result.status,302);
    assert.equal(result.headers.get("location"),"https://ifsigorta.com"+path);
    assert.equal(result.headers.get("referrer-policy"),"no-referrer");
  }
  assert.equal(www.fetch(new Request("https://ifsigorta.com/")).status,404);
  assert.equal(www.fetch(new Request("https://www.ifsigorta.com/",{method:"POST"})).status,405);
});
