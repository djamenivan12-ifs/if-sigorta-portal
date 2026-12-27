import { verifyStaff, type AuthDatabase } from "./auth.ts";
import { readBytes } from "./requests.ts";
interface Statement {bind(...v:unknown[]):Statement;first<T=unknown>():Promise<T|null>;all<T=unknown>():Promise<{results:T[]}>}
interface Database extends AuthDatabase {prepare(sql:string):Statement;batch(s:Statement[]):Promise<unknown[]>}
interface Env {
  APP_ENV:string;ENABLE_PREVIEW_AUTH?:string;ENABLE_PREVIEW_DELIVERY?:string;AUTH_ORIGIN?:string;DB?:Database;
  PREVIEW_ALLOWED_RECIPIENTS?:string;RESEND_API_KEY?:string;RESEND_FROM_EMAIL?:string;ADMIN_NOTIFICATION_EMAIL?:string;
  WHATSAPP_ACCESS_TOKEN?:string;WHATSAPP_PHONE_NUMBER_ID?:string;WHATSAPP_APP_SECRET?:string;WHATSAPP_WEBHOOK_VERIFY_TOKEN?:string;
}
type Event={id:string;request_id:string;template:string;lease_token:string};
type Reply={status:number;body:Record<string,unknown>};
const fail=(status:number,error:string):Reply=>({status,body:{success:false,error}});
const allowed=(env:Env,value:string)=>!!value&&(env.PREVIEW_ALLOWED_RECIPIENTS??"").split(",").map(x=>x.trim().toLowerCase()).includes(value.toLowerCase());
async function deliver(env:Env,event:Event):Promise<string>{
  const row=await env.DB!.prepare("SELECT r.request_code,r.source,r.preferred_language,r.calculated_price_minor,c.first_name,c.last_name,"+
    "c.whatsapp_country_code,c.whatsapp_number,p.company_name,p.whatsapp_country_code AS partner_country,p.whatsapp_number AS partner_phone "+
    "FROM insurance_requests r JOIN clients c ON c.id=r.client_id LEFT JOIN partners p ON p.id=r.partner_id WHERE r.id=?")
    .bind(event.request_id).first<{request_code:string;source:string;preferred_language:string;calculated_price_minor:number;first_name:string;last_name:string;
      whatsapp_country_code:string;whatsapp_number:string;company_name:string;partner_country:string;partner_phone:string}>();
  if(!row)throw Error("missing_request");
  let response:Response;
  if(event.template==="payment_admin"){
    const to=env.ADMIN_NOTIFICATION_EMAIL??"";
    if(!allowed(env,to)||!env.RESEND_API_KEY||!env.RESEND_FROM_EMAIL)throw Error("delivery_not_configured");
    response=await fetch("https://api.resend.com/emails",{method:"POST",signal:AbortSignal.timeout(15000),
      headers:{authorization:"Bearer "+env.RESEND_API_KEY,"content-type":"application/json","idempotency-key":event.id},
      body:JSON.stringify({from:env.RESEND_FROM_EMAIL,to:[to],subject:"Justificatif reçu — "+row.request_code,
        text:"Un justificatif est disponible pour "+row.request_code+". Montant attendu : "+(row.calculated_price_minor/100).toFixed(2)+" TRY."})});
    const data=await response.json() as {id?:string};if(!response.ok||!data.id)throw Error("provider_result_unknown");return data.id;
  }
  if(!["policy_available","partner_policy_available"].includes(event.template))throw Error("unknown_template");
  const partner=event.template==="partner_policy_available",to=partner?row.partner_country+row.partner_phone:row.whatsapp_country_code+row.whatsapp_number;
  if(!/^\d{5,25}$/.test(to)||!allowed(env,to)||!env.WHATSAPP_ACCESS_TOKEN||!/^\d+$/.test(env.WHATSAPP_PHONE_NUMBER_ID??""))throw Error("delivery_not_configured");
  const lang=partner?"fr":["fr","en","tr"].includes(row.preferred_language)?row.preferred_language:"fr";
  const name=partner?"partner_insurance_available_fr":"insurance_available_"+lang;
  const params=partner?[row.company_name,row.first_name+" "+row.last_name,row.request_code]:[row.first_name||"Client",row.request_code];
  response=await fetch("https://graph.facebook.com/v23.0/"+env.WHATSAPP_PHONE_NUMBER_ID+"/messages",{method:"POST",signal:AbortSignal.timeout(15000),
    headers:{authorization:"Bearer "+env.WHATSAPP_ACCESS_TOKEN,"content-type":"application/json"},
    body:JSON.stringify({messaging_product:"whatsapp",to,type:"template",biz_opaque_callback_data:event.lease_token,
      template:{name,language:{code:lang},components:[{type:"body",parameters:params.map(text=>({type:"text",text}))}]}})});
  const data=await response.json() as {messages?:{id?:string}[]};if(!response.ok||!data.messages?.[0]?.id)throw Error("provider_result_unknown");
  return data.messages[0].id;
}
export async function processNotifications(env:Env):Promise<{sent:number;failed:number}>{
  if(env.APP_ENV!=="preview"||env.ENABLE_PREVIEW_DELIVERY!=="true"||!env.DB)throw Error("delivery_disabled");
  const db=env.DB,now=Math.floor(Date.now()/1000);let sent=0,failed=0;
  // A lost lease may represent an accepted message. Require an operator to verify before retrying.
  await db.prepare("UPDATE notification_outbox SET status='failed',last_error='provider_result_unknown' WHERE status='processing' AND leased_at<?").bind(now-600).first();
  for(let i=0;i<3;i++){
    const token=crypto.randomUUID();
    const event=await db.prepare("UPDATE notification_outbox SET status='processing',lease_token=?,leased_at=?,attempts=attempts+1 "+
      "WHERE id=(SELECT id FROM notification_outbox WHERE status='pending' AND available_at<=? ORDER BY available_at,id LIMIT 1) AND status='pending' "+
      "RETURNING id,request_id,template,lease_token").bind(token,now,now).first<Event>();
    if(!event)break;
    let provider:string|null=null,error:string|null=null;
    try{provider=await deliver(env,event);}catch(e){error=e instanceof Error&&["delivery_not_configured","missing_request","unknown_template"].includes(e.message)?e.message:"provider_result_unknown";}
    await db.prepare("UPDATE notification_outbox SET status=?,provider_id=?,last_error=? WHERE id=? AND lease_token=? AND status='processing'")
      .bind(error?"failed":"sent",provider,error,event.id,token).first();
    if(error)failed++;else sent++;
  }
  return {sent,failed};
}
async function signature(secret:string,bytes:ArrayBuffer,header:string|null):Promise<boolean>{
  if(!header||!/^sha256=[0-9a-f]{64}$/i.test(header))return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const sig=Uint8Array.from(header.slice(7).match(/../g)!,x=>parseInt(x,16));
  return crypto.subtle.verify("HMAC",key,sig,bytes);
}
export async function whatsappWebhook(request:Request,env:Env):Promise<Response|null>{
  if(new URL(request.url).pathname!=="/api/webhooks/whatsapp")return null;
  const respond=(status:number)=>new Response(null,{status,headers:{"cache-control":"no-store"}});
  if(env.APP_ENV!=="preview")return respond(404);
  if(request.method==="GET"){
    const p=new URL(request.url).searchParams;
    if(!env.WHATSAPP_WEBHOOK_VERIFY_TOKEN||p.get("hub.mode")!=="subscribe"||p.get("hub.verify_token")!==env.WHATSAPP_WEBHOOK_VERIFY_TOKEN||!p.get("hub.challenge"))return respond(403);
    return new Response(p.get("hub.challenge"),{headers:{"cache-control":"no-store","content-type":"text/plain"}});
  }
  if(request.method!=="POST")return respond(405);
  if(!env.WHATSAPP_APP_SECRET||!env.WHATSAPP_PHONE_NUMBER_ID||!env.DB)return respond(503);
  const bytes=await readBytes(request,1024*1024);if(!bytes)return respond(413);
  if(!await signature(env.WHATSAPP_APP_SECRET,bytes,request.headers.get("x-hub-signature-256")))return respond(403);
  try{
    const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
    const statements:Statement[]=[];
    if(data.object==="whatsapp_business_account"&&Array.isArray(data.entry))for(const entry of data.entry)for(const change of entry.changes??[]){
      const v=change.value;if(v?.metadata?.phone_number_id!==env.WHATSAPP_PHONE_NUMBER_ID||!Array.isArray(v.statuses))continue;
      for(const s of v.statuses){
        const timestamp=Number(s.timestamp);
        if(typeof s.id!=="string"||s.id.length>512||!["sent","delivered","read","failed"].includes(s.status)||!Number.isSafeInteger(timestamp)||timestamp<=0)continue;
        if(statements.length>=50)return respond(413);
        const token=typeof s.biz_opaque_callback_data==="string"&&/^[0-9a-f-]{36}$/i.test(s.biz_opaque_callback_data)?s.biz_opaque_callback_data:"";
        statements.push(env.DB.prepare("INSERT OR IGNORE INTO notification_delivery_events(provider_id,status,event_time) "+
          "SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM notification_outbox WHERE provider_id=? OR (lease_token=? AND status='processing'))")
          .bind(s.id,s.status,timestamp,s.id,token));
      }
    }
    if(statements.length)await env.DB.batch(statements);return respond(200);
  }catch{return respond(400);}
}
export async function handleNotifications(request:Request,env:Env):Promise<Reply|null>{
  const path=new URL(request.url).pathname;
  if(!/^\/api\/admin\/notifications\/(diagnostics|process|retry)$/.test(path))return null;
  if(env.APP_ENV!=="preview"||env.ENABLE_PREVIEW_AUTH!=="true")return fail(404,"not_found");
  const action=path.split("/").pop();if(request.method!==(action==="diagnostics"?"GET":"POST"))return fail(405,"method_not_allowed");
  if(action!=="diagnostics"&&(!env.AUTH_ORIGIN||request.headers.get("origin")!==env.AUTH_ORIGIN))return fail(403,"origin_not_allowed");
  if(!env.DB)return fail(503,"service_unavailable");
  try{
    const user=await verifyStaff(request,env.DB,true);if(!user)return fail(401,"unauthenticated");if(user.role!=="admin")return fail(403,"forbidden");
    if(action==="diagnostics"){
      const rows=await env.DB.prepare("SELECT id,request_id,template,status,attempts,provider_id,last_error,created_at FROM notification_outbox ORDER BY created_at DESC LIMIT 200").all();
      return {status:200,body:{success:true,deliveryEnabled:env.ENABLE_PREVIEW_DELIVERY==="true",rows:rows.results}};
    }
    if(action==="process"){
      if(env.ENABLE_PREVIEW_DELIVERY!=="true")return fail(503,"delivery_disabled");
      return {status:200,body:{success:true,...await processNotifications(env)}};
    }
    const bytes=await readBytes(request,3000);if(!bytes)return fail(400,"invalid_body");
    let b:Record<string,unknown>;try{b=JSON.parse(new TextDecoder().decode(bytes));}catch{return fail(400,"invalid_body");}
    if(!b||typeof b.id!=="string"||!/^[a-f0-9]{32}$/.test(b.id)||b.providerConfirmedNotDelivered!==true||typeof b.reason!=="string"||
      !b.reason.trim()||b.reason.length>500)return fail(400,"provider_confirmation_required");
    const row=await env.DB.prepare("UPDATE notification_outbox SET status='pending',available_at=unixepoch(),attempts=0,lease_token=NULL,leased_at=NULL,last_error=? "+
      "WHERE id=? AND status='failed' AND NOT EXISTS (SELECT 1 FROM notification_delivery_events d WHERE d.provider_id=notification_outbox.provider_id "+
      "AND d.status IN ('delivered','read')) RETURNING id").bind("Verified by "+user.id+": "+b.reason.trim(),b.id).first();
    return row?{status:200,body:{success:true}}:fail(409,"notification_conflict");
  }catch{return fail(503,"service_unavailable");}
}
