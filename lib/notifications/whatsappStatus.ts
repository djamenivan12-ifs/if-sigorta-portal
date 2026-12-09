import {createServiceClient} from "@/lib/supabase/service";
type Status={id?:unknown;status?:unknown;timestamp?:unknown;biz_opaque_callback_data?:unknown;errors?:Array<{code?:unknown}>};
type Envelope={object?:string;entry?:Array<{changes?:Array<{value?:{metadata?:{phone_number_id?:string};statuses?:Status[]}}>}>};
export async function recordWhatsAppStatuses(body:unknown) {
 const envelope=body as Envelope;
 if(envelope?.object!=="whatsapp_business_account")return;
 const db=createServiceClient();
 for(const entry of envelope.entry??[])for(const change of entry.changes??[]){
  const value=change.value;
  if(!process.env.WHATSAPP_PHONE_NUMBER_ID||value?.metadata?.phone_number_id!==process.env.WHATSAPP_PHONE_NUMBER_ID)continue;
  for(const item of value.statuses??[]){
   if(typeof item.id!=="string"||item.id.length>512||typeof item.status!=="string"||!["sent","delivered","read","failed"].includes(item.status))continue;
   const timestamp=Number(item.timestamp)*1000;if(!Number.isFinite(timestamp)||timestamp<=0||timestamp>8640000000000000)continue;
   const token=typeof item.biz_opaque_callback_data==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(item.biz_opaque_callback_data)?item.biz_opaque_callback_data:null;
   const code=item.errors?.find(error=>typeof error.code==="number")?.code;
   const {error}=await db.rpc("record_notification_delivery",{p_provider_id:item.id,p_status:item.status,p_at:new Date(timestamp).toISOString(),p_error:item.status==="failed"?`Échec WhatsApp${code?` (code ${code})`:""}.`:null,p_lease_token:token});
   if(error)throw Error("Accusé de livraison non enregistré.");
  }
 }
}
