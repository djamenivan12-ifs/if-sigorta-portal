// Separate private synthetic rehearsal. No real credentials or database bindings.
import {DurableObject,WorkerEntrypoint} from "cloudflare:workers";
import {launch,limits} from "@cloudflare/playwright";
import {reviewAcquisition} from "./browser-acquisition-preview.mjs";
import {consumeOnce,inspectConsumedPermit} from "./hosted-login-permit.mjs";
import {matchesInvocationToken} from "./hosted-login-invocation.mjs";
import {rehearseSameTab} from "./synthetic-same-tab-cycle.mjs";
export class PreparationPermit extends DurableObject{
 async consume(){return consumeOnce(this.ctx.storage);}
 async inspect(){return inspectConsumedPermit(this.ctx.storage);}
}
export class PreparationPreview extends WorkerEntrypoint{
 async status(){return {mode:"synthetic-preparation",enabled:this.env.IF_AUTO_PREPARATION_MODE==="synthetic-only",providerContacted:false,canPurchase:false,canUpload:false};}
 async diagnostic(){
  const base={mode:"closed_preparation_diagnostic",syntheticOnly:true,browserInvoked:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false};
  if(this.env.IF_AUTO_PREPARATION_MODE!=="off"||this.env.IF_AUTO_PREPARATION_BUDGET_APPROVED!=="0")return {...base,status:"blocked",reason:"gates_not_closed"};
  const read=async scenario=>{try{const ns=this.env.PREPARATION_PERMIT;const state=await ns.get(ns.idFromName("preparation-fixture-v1-"+scenario)).inspect();return ["unused","consumed","unknown"].includes(state)?state:"unknown";}catch{return "unknown";}};
  let acquisition;try{acquisition=reviewAcquisition(await limits(this.env.BROWSER));}catch{acquisition=reviewAcquisition(null);}
  return {...base,status:"observed",oneYearPermit:await read("new-one-year"),twoYearPermit:await read("existing-two-year"),acquisition:acquisition.reason,dailyBudgetVerified:false};
 }
 async run(token,scenario){
  const base={syntheticOnly:true,providerContacted:false,purchasePerformed:false,canPurchase:false,canUpload:false,automaticRetryAllowed:false};
  if(this.env.IF_AUTO_PREPARATION_MODE!=="synthetic-only"||this.env.IF_AUTO_PREPARATION_BUDGET_APPROVED!=="1"||!matchesInvocationToken(this.env.PREPARATION_TOKEN,token))return {...base,status:"blocked",reason:"configuration_closed"};
  if(!["new-one-year","existing-two-year"].includes(scenario))return {...base,status:"blocked",reason:"invalid_scenario"};
  // Check availability before consuming a scenario permit; this is not a daily quota measurement.
  let availability;
  try{availability=reviewAcquisition(await limits(this.env.BROWSER));}catch{availability=reviewAcquisition(null);}
  if(availability.status!=="available")return {...base,status:"blocked",reason:availability.reason};
  // One permit per fixed scenario in this dedicated namespace. No reset.
  return rehearseSameTab({mode:"synthetic-only",scenario,binding:this.env.BROWSER,launch:binding=>launch(binding),consumePermit:async()=>{try{const ns=this.env.PREPARATION_PERMIT;return await ns.get(ns.idFromName("preparation-fixture-v1-"+scenario)).consume()===true;}catch{return false;}}});
 }
}
export default {fetch(){return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}});}};
