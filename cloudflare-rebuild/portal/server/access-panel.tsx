"use client";
import {useEffect,useState} from "react";

type Person={id:string;email:string;name:string;partner:boolean;seen:boolean;first:boolean;activated:boolean;until:number|null};
type Pass={code:string;expiresAt:number};

export default function AccessPanel({people}:{people:Person[]}) {
  const [selected,select]=useState("");
  const [expiry,remember]=useState<Record<string,number>>({});
  const [pass,setPass]=useState<Pass|null>(null);
  const [pending,busy]=useState(false);
  const [message,say]=useState("");
  useEffect(()=>{
    if(!pass)return;
    const clear=()=>{setPass(null);say("Code masqué. Vérifiez sa validité avant transmission.");};
    const timer=setTimeout(clear,Math.max(0,Math.min(1800000,pass.expiresAt*1000-Date.now())));
    window.addEventListener("pagehide",clear);
    return ()=>{clearTimeout(timer);window.removeEventListener("pagehide",clear);};
  },[pass]);
  async function issue(id:string){
    if(pending||selected!==id)return;
    busy(true);setPass(null);say("");
    try{
      const response=await fetch("/api/admin/staff/"+encodeURIComponent(id)+"/recovery",{
        method:"POST",mode:"same-origin",cache:"no-store",redirect:"error"
      });
      const result=await response.json();
      if(response.status===429){say("Limite atteinte. Réessayez dans dix minutes.");return;}
      if(!response.ok||!/^[a-f0-9]{64}$/.test(result.code)||!Number.isSafeInteger(result.expiresAt))throw Error();
      remember(previous=>({...previous,[id]:result.expiresAt}));
      setPass({code:result.code,expiresAt:result.expiresAt});
    }catch{say("Impossible de créer ce code. Vérifiez votre session et l’état du compte.");}
    finally{busy(false);}
  }
  async function copy(){
    const person=people.find(p=>p.id===selected);
    if(!person||!pass||Date.now()>=pass.expiresAt*1000)return;
    try{
      const until=new Date(pass.expiresAt*1000).toLocaleString("fr-FR",{timeZone:"Europe/Istanbul",dateStyle:"short",timeStyle:"short"});
      const invitation=["Bonjour,","Voici votre accès personnel à IF Sigorta.",
        "1. Ouvrez "+window.location.origin+"/activation",
        "2. Collez ce code confidentiel à usage unique puis choisissez votre mot de passe.",
        pass.code,"Ce code expire le "+until+" (heure d’Istanbul).",
        "3. Connectez-vous avec votre adresse habituelle sur "+window.location.origin+(person.partner?"/partenaire/connexion":"/admin/connexion"),
        "Ne communiquez ce code à personne. IF Sigorta ne vous demandera jamais votre mot de passe."];
      await navigator.clipboard.writeText(invitation.join("\n"));
      say("Invitation copiée. Envoyez-les uniquement au titulaire vérifié.");
    }catch{say("Copiez le code manuellement puis transmettez-le en privé.");}
  }
  const button="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
  return <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
    {!people.length&&<p className="p-5">Aucun compte actif à afficher.</p>}
    {people.map(p=><article key={p.id} className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{p.name} · {p.partner?"Partenaire":"Agent"}</p>
          <p className="break-all text-sm text-slate-600">{p.email}</p>
          <p className="text-xs text-slate-500">{p.seen?"Connexion déjà enregistrée":p.activated?"Mot de passe défini":p.first?"Activation à effectuer":"Aucune connexion enregistrée"}
          {(expiry[p.id]??p.until)?<span className="block text-amber-800">Dernier code valable jusqu’au {new Date((expiry[p.id]??p.until??0)*1000).toLocaleString("fr-FR",{timeZone:"Europe/Istanbul"})} (Istanbul)</span>:null}</p>
        </div>
        <button type="button" className={button} disabled={pending} onClick={()=>{
          select(selected===p.id?"":p.id);setPass(null);say("");
        }}>{selected===p.id?"Fermer":p.first?"Préparer l’invitation":"Réinitialiser l’accès"}</button>
      </div>
      {selected===p.id&&<div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-800">
        {pass?<>
          <p>Code à usage unique valable jusqu’à {new Date(pass.expiresAt*1000).toLocaleTimeString("fr-FR")}. Il disparaîtra en fermant ce panneau.</p>
          <code className="block select-all break-all rounded-lg border bg-white p-3">{pass.code}</code>
          <button type="button" className={button} onClick={copy}>Copier l’invitation privée</button>
        </>:<>
          <p>Le nouveau code annule les codes précédents pour ce compte. Le mot de passe actuel reste valable jusqu’à l’utilisation du code.</p>
          <button type="button" disabled={pending} className={button} onClick={()=>issue(p.id)}>
            {pending?"Création en cours…":"Identité vérifiée, créer le code"}
          </button>
        </>}
        <p role="status">{message}</p>
      </div>}
    </article>)}
  </div>;
}
