"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";

export default function SendPolicyNotificationButton({requestId}:{requestId:string}) {
 const router=useRouter();
 const operation=useRef<string|null>(null),busy=useRef(false);
 const [pending,setPending]=useState(false),[cooldown,setCooldown]=useState(0);
 const [notice,setNotice]=useState<{text:string;error:boolean}|null>(null);
 useEffect(()=>{if(!cooldown)return;const timer=setTimeout(()=>setCooldown(cooldown-1),1000);return()=>clearTimeout(timer);},[cooldown]);
 async function send(){
  if(busy.current||cooldown>0)return;
  busy.current=true;setPending(true);setNotice(null);
  operation.current??=crypto.randomUUID();
  try{
   const response=await fetch(`/api/admin/requests/${requestId}/whatsapp`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operationId:operation.current})});
   const result=await response.json();
   if(result.completed===true)operation.current=null;
   setCooldown(result.retryAfter??60);
   setNotice({text:result.error??result.message??"L’envoi n’a pas pu être confirmé.",error:!result.success&&response.status!==202});
  }catch{
   setCooldown(60);
   setNotice({text:"Connexion interrompue : le résultat de l’envoi est incertain. Rechargez le dossier pour vérifier son état.",error:true});
  }finally{busy.current=false;setPending(false);router.refresh();}
 }
 return <div className="mt-4">
  <button type="button" onClick={()=>void send()} disabled={pending||cooldown>0} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-lime px-4 py-2 text-sm font-bold text-brand-navy disabled:cursor-not-allowed disabled:opacity-60">{pending?"Envoi en cours…":cooldown>0?`Réessayer dans ${cooldown} s`:"Envoyer la notification WhatsApp"}</button>
  {notice&&<p role={notice.error?"alert":"status"} className={`mt-2 text-sm ${notice.error?"text-red-700":"text-slate-700"}`}>{notice.text}</p>}
 </div>;
}
