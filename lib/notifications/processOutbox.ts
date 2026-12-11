import "server-only";
import {ProviderError,notificationFailure} from "@/lib/notifications/providerError";
import {Resend} from "resend";
import {paymentReviewPath} from "@/lib/insurance/smartMail";
import {createServiceClient} from "@/lib/supabase/service";
import {sendWhatsAppMessage,sendPartnerWhatsAppMessage} from "@/lib/whatsapp/sendWhatsAppMessage";
export type NotificationEvent={id:string;lease_token:string;event_key:string;template:string;payload:Record<string,string>};
const escape=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);
export async function processOutbox(){
 const db=createServiceClient();const {data,error}=await db.rpc("claim_notifications",{p_limit:3});if(error)throw Error("File de notifications indisponible.");
 let sent=0,failed=0;
 for(const event of (data??[]) as NotificationEvent[]){
  const result=await processClaimedNotification(event,db);sent+=result.sent;failed+=result.failed;
 }
 return {sent,failed};
}
// Both the automatic queue and the dossier button use the same provider request.
// Only an event atomically leased by the database may enter this function.
export async function processClaimedNotification(event:NotificationEvent,db=createServiceClient()){
 let failure:string|null=null;let providerId:string|null=null;const p=event.payload;
  try{
   if(event.template==="payment_admin"){
    if(!process.env.RESEND_API_KEY||!process.env.ADMIN_NOTIFICATION_EMAIL)throw Error("Configuration e-mail absente.");
    const reviewUrl=new URL(paymentReviewPath(event.id),process.env.NEXT_PUBLIC_SITE_URL || "https://ifsigorta.com").toString();
    const {data:sendData,error:sendError}=await new Resend(process.env.RESEND_API_KEY).emails.send({from:process.env.RESEND_FROM_EMAIL??"IF Sigorta <notifications@ifsigorta.com>",to:process.env.ADMIN_NOTIFICATION_EMAIL,subject:"Justificatif de paiement reçu — "+p.requestCode,html:"<p>Un justificatif de paiement est disponible pour le dossier <strong>"+escape(p.requestCode)+"</strong>.</p><p>Source : "+escape(p.source)+". Montant attendu : "+escape(p.amount)+" TL.</p><p><a style=\"display:inline-block;padding:12px 20px;background:#AEED02;color:#011A2E;font-weight:bold;border-radius:8px;text-decoration:none\" href=\""+escape(reviewUrl)+"\">Confirmer le paiement</a></p><p>Vérifiez la réception effective du paiement. Connexion administrateur requise ; aucune validation à la simple ouverture du lien.</p>"},{idempotencyKey:event.id});
    if(sendError)throw new ProviderError("Resend",sendError.name);
    providerId=sendData?.id??null;
   }else if(event.template==="assignment_email"){
    if(!process.env.RESEND_API_KEY||!p.agentEmail)throw Error("Configuration e-mail ou destinataire absent.");
    const {data:recipient,error:recipientError}=await db.auth.admin.getUserById(p.agentId);
    if(recipientError||!recipient.user||recipient.user.email?.trim()!==p.agentEmail||!["admin","agent"].includes(recipient.user.app_metadata?.role))throw Error("Destinataire modifié.");
    const {data:sendData,error:sendError}=await new Resend(process.env.RESEND_API_KEY).emails.send({from:process.env.RESEND_FROM_EMAIL??"IF Sigorta <notifications@ifsigorta.com>",to:p.agentEmail,subject:"Nouveau dossier attribué — "+p.requestCode,html:"<p>Bonjour "+escape(p.agentName)+",</p><p>Le dossier <strong>"+escape(p.requestCode)+"</strong> de "+escape(p.clientName)+" vous a été attribué. Connectez-vous à IF Sigorta pour le consulter.</p>"},{idempotencyKey:event.id});
    if(sendError)throw new ProviderError("Resend",sendError.name);
    providerId=sendData?.id??null;
   }else if(event.template==="if_auto_completed" || event.template==="if_auto_alert"){
    if(!process.env.RESEND_API_KEY||!process.env.ADMIN_NOTIFICATION_EMAIL)throw Error("Configuration e-mail absente.");
    const completed=event.template==="if_auto_completed";
    const reasons:Record<string,string>={credit:"Crédit insuffisant",price:"Écart tarifaire",identity:"Identité à vérifier",provider:"Skyline indisponible",uncertain_purchase:"Achat incertain — ne pas relancer",missing_policy:"Police manquante",finalization:"Finalisation à vérifier"};
    const details=completed ? "<p>Partenaire : Skyline · "+escape(p.product)+"</p><p>Durée : "+escape(p.duration)+" an(s). Montant : "+escape(p.amount)+" TL. Coût : "+escape(p.cost)+" TL. Marge brute : "+escape(p.margin)+" TL.</p><p>Les polices sont enregistrées. La notification WhatsApp est gérée par IF Sigorta ; sa livraison reste à vérifier.</p>" : "<p>"+escape(reasons[p.code]??"Vérification nécessaire")+". Consultez le dossier avant toute reprise.</p>";
    const {data:sendData,error:sendError}=await new Resend(process.env.RESEND_API_KEY).emails.send({from:process.env.RESEND_FROM_EMAIL??"IF Sigorta <notifications@ifsigorta.com>",to:process.env.ADMIN_NOTIFICATION_EMAIL,subject:(completed?"IF AUTO — Assurance disponible : ":"IF AUTO — Intervention requise : ")+p.requestCode,html:"<p>Dossier <strong>"+escape(p.requestCode)+"</strong></p>"+details},{idempotencyKey:event.id});
    if(sendError)throw new ProviderError("Resend",sendError.name);
    providerId=sendData?.id??null;
   }else if(event.template==="policy_available"){
    if(!p.phoneNumber)throw Error("Destinataire WhatsApp absent.");const result=await sendWhatsAppMessage({eventId:event.lease_token,phoneNumber:p.phoneNumber,matricule:p.matricule,firstName:p.firstName,preferredLanguage:p.preferredLanguage});providerId=result.messages?.[0]?.id??null;
   }else if(event.template==="partner_policy_available"){
    if(!p.phoneNumber)throw Error("Destinataire WhatsApp absent.");const result=await sendPartnerWhatsAppMessage({eventId:event.lease_token,phoneNumber:p.phoneNumber,matricule:p.matricule,partnerName:p.partnerName,clientName:p.clientName});providerId=result.messages?.[0]?.id??null;
   }else throw Error("Modèle inconnu.");
   if(!providerId)throw Error("Réponse fournisseur sans identifiant.");
  }catch(error){failure=notificationFailure(error);}
  const {data:finished,error:finishError}=await db.rpc("finish_notification_result",{p_id:event.id,p_token:event.lease_token,p_error:failure,p_provider_id:providerId});
  if(finishError||!finished)throw Error("Le résultat de l’envoi n’a pas pu être enregistré. Vérifier avant relance.");
 return {sent:failure?0:1,failed:failure?1:0,error:failure};
}
