// Standalone private Worker candidate. No public invocation, schedule or queue.
import {DurableObject,WorkerEntrypoint} from "cloudflare:workers";
import {launch} from "@cloudflare/playwright";
import {consumeOnce,consumeHostedLoginPermit} from "./hosted-login-permit.mjs";
import {checkHostedInvocation,blockedInvocation} from "./hosted-login-invocation.mjs";
import {hostedLoginPreview} from "./cloudflare-login-preview.mjs";
export class LoginPermit extends DurableObject{
 async consume(){return consumeOnce(this.ctx.storage);}
}
export class LoginPreview extends WorkerEntrypoint{
 // Only an explicitly bound, separately reviewed internal Worker may call this.
 // Arguments cannot supply credentials, origin, permit id or a browser script.
 async status(){
  return {mode:"hosted_login_only_preview",hostedLoginEnabled:this.env.IF_AUTO_HOSTED_LOGIN_MODE==="login-only",providerApproved:this.env.IF_AUTO_PROVIDER_LOGIN_APPROVED==="1",canPurchase:false,canUpload:false,automaticRetryAllowed:false};
 }
 async run(token){
  const refusal=checkHostedInvocation(this.env,token);
  if(refusal)return blockedInvocation(refusal);
  return hostedLoginPreview(this.env,{launch:binding=>launch(binding),consumePermit:()=>consumeHostedLoginPermit(this.env.LOGIN_PERMIT)});
 }
}
export default {fetch(){return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}});}};
