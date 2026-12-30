import test from "node:test";
import assert from "node:assert/strict";
import {loginGate, login, site, supervisedLogin} from "./login-only.mjs";
import {checkOutcome} from "../worker/scripts/record-if-auto-check.mjs";

const api="https://api.skylinegroupsigorta.com";
const post={url:api+"/auth/login",method:"POST",main:true,kind:"xhr",current:login,navigation:false};
test("the operator may submit one sign-in, with no purchase, quote or retry",()=>{
  const g=loginGate();
  assert.equal(g.allow(post),false);
  g.arm();
  for (const variant of [
    {url:site+"/login"},{url:api+"/purchase"},{url:api+"/issue"},{url:api+"/quote"},
    {url:api+"/credit"},{url:api+"/login?redirect=foo"},{url:api+".invalid/login"},
    {url:api+"/purchase",method:"GET"},{url:api+"/%71uote",method:"GET"},{url:api+"/payment/login"},
    {url:"http://api.skylinegroupsigorta.com/login"},{method:"DELETE"},{method:"PUT"},
    {current:site+"/"},{main:false},{navigation:true},{kind:"document"},
  ]) assert.equal(g.allow({...post,...variant}),false);
  assert.equal(g.allow(post),true);
  assert.equal(g.attempted(),true);
  g.arm();
  assert.equal(g.allow(post),false);
  assert.equal(g.allow({...post,method:"GET",navigation:true,url:site+"/"}),true);
  g.stop();
  assert.equal(g.allow({...post,method:"GET"}),false);
});

test("other documents, embedded frames and redirects never authorize a login",()=>{
  const g=loginGate();
  const doc={...post,url:login,navigation:true,method:"GET",current:"about:blank"};
  assert.equal(g.allow(doc),true);
  for(const change of [{url:site+"/"},{url:site+"/app/yssatinalma"},{main:false},{url:login+"?next=/buy"}])
    assert.equal(g.allow({...doc,...change}),false);
});

test("a failed browser setup gets closed without returning any diagnostic contents",async()=>{
  let closed=0;
  const r=await supervisedLogin({newContext(){throw Error("private input");},async close(){closed++;}});
  assert.equal(closed,1);
  assert.equal(r.verified,false);
  assert.equal(r.canPurchase,false);
  assert.equal(JSON.stringify(r).includes("private input"),false);
});

// A browser double has no network, real account, password field values or cookies.
function fixture(code=200,failClose=false) {
  let route, dashboard=false, closed=0, aborts=0;
  const visible={isVisible:async()=>true};
  const page={
    url:()=>dashboard?site+"/":login, isClosed:()=>false, mainFrame:()=>page,
    on(){}, goto:async()=>{}, getByRole:()=>({...visible,count:()=>1}),
    getByText:()=>({...visible,first:()=>visible}),
    locator:selector=>({waitFor:async()=>{},count:()=>Number(selector.startsWith("input")&&!dashboard)}),
  };
  const context={newPage:()=>page,on(){},routeWebSocket(){},route:(_,fn)=>{route=fn;},pages:()=>[page]};
  const browser={newContext:()=>context,close(){closed++;if(failClose)throw Error();}};
  return {browser,closed:()=>closed,aborts:()=>aborts,send:()=>route({
    request:()=>({url:()=>post.url,method:()=>"POST",resourceType:()=>"xhr",isNavigationRequest:()=>false,frame:()=>page}),
    fetch:async opts=>{
      assert.equal(opts.maxRedirects,0);
      assert.equal(opts.maxRetries,0);
      return {status:()=>code,ok:()=>code===200};
    },
    fulfill(){dashboard=code===200;}, abort(){aborts++;},
  })};
}

test("only a verified dashboard with a closed session is reported as successful",async()=>{
  for(const [code,failClose,expected] of [[200,false,"verified_closed"],[302,false,"unconfirmed_closed"],
    [401,false,"unconfirmed_closed"],[200,true,null]]){
    const f=fixture(code,failClose);
    const result=await supervisedLogin(f.browser,{onReady:()=>void f.send(),timeoutMs:2400});
    assert.equal(f.closed(),1);
    assert.equal(f.aborts(),Number(code===302));
    assert.equal(checkOutcome("SKYLINE_LOGIN_READY\r\n"+JSON.stringify(result)),expected);
    assert.equal(result.verified,expected==="verified_closed");
  }
});

test("the preview reporter refuses unattempted, inconsistent, open or sensitive checks",()=>{
  const r={verified:true,submitted:true,closed:true,reason:"dashboard_verified",canPurchase:false,canUpload:false};
  for(const change of [{submitted:false},{closed:false},{verified:false},{canUpload:true},{canPurchase:true},
    {reason:"operator_timeout"},{extra:"private"}]) assert.equal(checkOutcome(JSON.stringify({...r,...change})),null);
  for(const input of [null,"","hidden\n"+JSON.stringify(r),"*".repeat(513),"{","false"])
    assert.equal(checkOutcome(input),null);
});
