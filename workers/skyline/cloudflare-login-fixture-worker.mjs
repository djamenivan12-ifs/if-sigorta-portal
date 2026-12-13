// Temporary synthetic-only Worker. No real credentials, provider or Supabase bindings.
import {DurableObject} from "cloudflare:workers";
import {launch} from "@cloudflare/playwright";
import {consumeOnce,consumeHostedLoginPermit} from "./hosted-login-permit.mjs";
import {isEmptyFixtureRequest} from "./cloudflare-login-fixture-request.mjs";
import {runLoginFixture} from "./cloudflare-login-fixture.mjs";
export class FixturePermit extends DurableObject{
 async consume(){return consumeOnce(this.ctx.storage);}
}
const response=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(request.method!=="POST"||u.pathname!=="/fixture"||u.search)return response({error:"not_found"},404);
 const token=env.FIXTURE_TOKEN;
 if(env.IF_AUTO_FIXTURE_MODE!=="synthetic-only"||typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))return response({error:"disabled"},503);
 const a=new TextEncoder().encode(request.headers.get("Authorization")??""),b=new TextEncoder().encode("Bearer "+token);
 if(a.length!==b.length||!crypto.subtle.timingSafeEqual(a,b))return response({error:"unauthorized"},401);
 if(!await isEmptyFixtureRequest(request))return response({error:"unexpected_body"},400);
 const result=await runLoginFixture({binding:env.BROWSER,launch:binding=>launch(binding),consumePermit:()=>consumeHostedLoginPermit(env.FIXTURE_PERMIT)});
 return response(result,result.status==="passed"?200:409);
}};
