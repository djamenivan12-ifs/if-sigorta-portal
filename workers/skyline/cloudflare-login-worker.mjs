// Standalone private Worker candidate. No public invocation, schedule or queue.
import {DurableObject,WorkerEntrypoint} from "cloudflare:workers";
import {launch} from "@cloudflare/playwright";
import {consumeOnce,consumeHostedLoginPermit} from "./hosted-login-permit.mjs";
import {hostedLoginPreview} from "./cloudflare-login-preview.mjs";
export class LoginPermit extends DurableObject{
 async consume(){return consumeOnce(this.ctx.storage);}
}
export class LoginPreview extends WorkerEntrypoint{
 // Only an explicitly bound, separately reviewed internal Worker may call this.
 // Arguments cannot supply credentials, origin, permit id or a browser script.
 async run(){
  return hostedLoginPreview(this.env,{launch:binding=>launch(binding),consumePermit:()=>consumeHostedLoginPermit(this.env.LOGIN_PERMIT)});
 }
}
export default {fetch(){return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}});}};
