// Separate synthetic scheduler candidate. No production credentials or queue.
// No authenticated daily usage reader exists; deployed scheduler stays held.
import {DurableObject} from "cloudflare:workers";
import {limits} from "@cloudflare/playwright";
import {candidateScheduled} from "./cloudflare-runtime-candidate.mjs";
import {inspectSyntheticRuntimeLock} from "./synthetic-runtime-lock.mjs";
export class SyntheticRuntimeCoordinator extends DurableObject{
 async scheduledTick(cron,scheduledTime){
  // Deliberately do not substitute acquisition limits for daily browser usage.
  return candidateScheduled({cron,scheduledTime},this.env,{storage:this.ctx.storage,readAcquisition:()=>limits(this.env.BROWSER)});
 }
 async status(){
  return inspectSyntheticRuntimeLock(this.ctx.storage);
 }
}
const stub=env=>env.SYNTHETIC_RUNTIME.get(env.SYNTHETIC_RUNTIME.idFromName("synthetic-runtime-v1"));
export default {
 fetch(){return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}});},
 async scheduled(controller,env){
  controller.noRetry?.();
  if(env.IF_AUTO_RUNTIME_MODE!=="synthetic-only"||env.IF_AUTO_SYNTHETIC_JOB_MODE!=="synthetic-only")return;
  try{await stub(env).scheduledTick(controller.cron,controller.scheduledTime);}catch{console.warn(JSON.stringify({event:"if_auto_coordinator_hold",reason:"coordinator_unavailable",syntheticOnly:true}));}
 }
};
