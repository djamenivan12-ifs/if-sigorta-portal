import "server-only";

type Row = Record<string, unknown>;
async function inspect(url: string, token: string | undefined): Promise<{ok: boolean; status: number; data: Row}> {
  if (!token) return {ok:false,status:0,data:{name:"configuration_missing"}};
  try {
    const response = await fetch(url, {headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.timeout(10000)});
    const data = await response.json();
    return {ok:response.ok,status:response.status,data};
  } catch { return {ok:false,status:0,data:{name:"provider_unreachable"}}; }
}
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.filter(v=>v&&typeof v==="object") : [];
const failure = (r: {status:number;data:Row}) => ({status:r.status,code:typeof r.data.name === "string"?r.data.name:((r.data.error as Row|undefined)?.code??"provider_error")});
export async function notificationDiagnostics() {
  const token=process.env.WHATSAPP_ACCESS_TOKEN;
  const waba=process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const phone=process.env.WHATSAPP_PHONE_NUMBER_ID;
  const emails=await inspect("https://api.resend.com/emails?limit=100",process.env.RESEND_API_KEY);
  const domains=await inspect("https://api.resend.com/domains",process.env.RESEND_API_KEY);
  const [templates,phoneInfo,subscriptions] = await Promise.all([
    inspect(`https://graph.facebook.com/v23.0/${waba}/message_templates?fields=name,language,status,quality_score&limit=100`,waba?token:undefined),
    inspect(`https://graph.facebook.com/v23.0/${phone}?fields=id,quality_rating,code_verification_status`,phone?token:undefined),
    inspect(`https://graph.facebook.com/v23.0/${waba}/subscribed_apps`,waba?token:undefined),
  ]);
  const recipient=(process.env.ADMIN_NOTIFICATION_EMAIL??"").trim().toLowerCase();
  const matches=rows(emails.data.data).filter(row=>Array.isArray(row.to)&&row.to.some(value=>typeof value==="string"&&value.toLowerCase()===recipient)&&typeof row.subject==="string"&&row.subject.startsWith("Justificatif de paiement reçu"));
  return {
    checkedAt:new Date().toISOString(),
    email:{configured:Boolean(process.env.RESEND_API_KEY&&recipient),recipientDomain:recipient.split("@")[1]??null,
      recent:emails.ok?matches.slice(0,30).map(row=>({id:row.id,createdAt:row.created_at,status:row.last_event})):[],
      ...(emails.ok?{}:{error:failure(emails)}),
      domains:domains.ok?rows(domains.data.data).map(row=>({name:row.name,status:row.status})):[],
      ...(domains.ok?{}:{domainError:failure(domains)})},
    whatsapp:{configured:Boolean(token&&phone),webhookSignatureConfigured:Boolean(process.env.WHATSAPP_APP_SECRET||process.env.META_APP_SECRET),
      phone:phoneInfo.ok?{quality:phoneInfo.data.quality_rating,verification:phoneInfo.data.code_verification_status}:failure(phoneInfo),
      templates:templates.ok?rows(templates.data.data).filter(row=>String(row.name).includes("insurance_available")).map(row=>({name:row.name,language:row.language,status:row.status,quality:row.quality_score})):[],
      ...(templates.ok?{}:{templateError:failure(templates)}),
      subscribedApps:subscriptions.ok?rows(subscriptions.data.data).length:null,
      ...(subscriptions.ok?{}:{subscriptionError:failure(subscriptions)})}
  };
}
