import {createServiceClient} from "@/lib/supabase/service";
import {deliveryLabel} from "@/lib/notifications/deliveryLabel";
import {manualPolicyMessage} from "@/lib/whatsapp/manualPolicyMessage";
export default async function PolicyNotification({requestId,phone,name,code,partner,language,canSend}:{requestId:string;phone:string;name:string;code:string;partner:boolean;language?:string|null;canSend:boolean}) {
 const {data,error}=await createServiceClient().from("notification_outbox").select("status,delivery_status,delivery_error,last_error,created_at").eq("request_id",requestId).in("template",["policy_available","partner_policy_available"]).order("created_at",{ascending:false}).limit(1).maybeSingle();
 const manual=manualPolicyMessage({requestId,phone,name,code,partner,language});
 return <section className="mt-4 rounded-2xl border border-slate-200 bg-brand-ice p-4 sm:p-5" aria-label="Notification de disponibilité">
 <h3 className="font-semibold text-brand-navy">Informer {partner?"le partenaire":"le client"}</h3>
 <p role="status" className="mt-2 text-sm text-slate-700">{error?"État de l’envoi indisponible.":data?deliveryLabel(data.status,data.delivery_status):"Aucun envoi automatique enregistré."}</p>
 {data?.delivery_error||data?.last_error?<p className="mt-2 break-words text-xs text-amber-800">{data.delivery_error??data.last_error}</p>:null}
 {canSend&&manual?<><a href={manual.url} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-lime px-4 py-2 text-sm font-bold text-brand-navy">Envoyer un message WhatsApp</a><p className="mt-2 text-xs leading-5 text-slate-600">Ouvre WhatsApp vers +{manual.phone} avec le message prêt. Vérifiez le destinataire puis appuyez sur Envoyer dans WhatsApp. Cette ouverture ne confirme pas l’envoi.</p></>:<p className="mt-3 text-xs text-slate-600">{canSend?"Numéro WhatsApp absent ou invalide : vérifiez les coordonnées avant de contacter le destinataire.":"Prenez en charge ce dossier pour envoyer un message."}</p>}
 </section>;
}
