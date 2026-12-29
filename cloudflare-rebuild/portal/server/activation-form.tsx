"use client";
import {useState,type FormEvent} from "react";

export default function Activation(){
  const [done,finish]=useState(false);
  const [pending,busy]=useState(false);
  const [message,say]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(pending)return;
    const form=e.currentTarget;
    const data=new FormData(form);
    const code=String(data.get("activation")??"").trim();
    const password=String(data.get("password")??"");
    if(!/^[a-f0-9]{64}$/.test(code)){say("Collez le code de 64 caractères reçu de votre administrateur.");return;}
    if(Array.from(password).length<12||new TextEncoder().encode(password).length>128){say("Utilisez au moins 12 caractères et 128 octets maximum.");return;}
    if(password!==data.get("confirm")){say("Les deux mots de passe sont différents.");return;}
    busy(true);say("");
    try{
      const response=await fetch("/api/auth/recover",{method:"POST",cache:"no-store",mode:"same-origin",
        redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({code,password})});
      if(response.status===429){say("Trop de tentatives. Réessayez dans dix minutes.");return;}
      if(response.status===400){say("Code incorrect, expiré ou déjà utilisé. Demandez un nouveau code à votre administrateur.");return;}
      if(!response.ok||!(await response.json()).success)throw Error();
      form.reset();finish(true);
    }catch{say("Le service est momentanément indisponible. Réessayez dans quelques instants.");}
    finally{busy(false);}
  }
  const field="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base";
  if(done)return <div className="space-y-4">
    <p role="status">Votre mot de passe est enregistré. Connectez-vous avec votre adresse habituelle.</p>
    <a className="block rounded-lg bg-blue-800 p-3 text-center font-semibold text-white" href="/partenaire/connexion">Connexion partenaire</a>
    <a className="block text-center text-blue-800 underline" href="/admin/connexion">Connexion agent</a>
  </div>;
  return <form method="post" onSubmit={submit} className="space-y-4 text-sm">
    <p className="leading-6 text-slate-600">Utilisez le code confidentiel fourni par votre administrateur. Il est valable une seule fois pendant 30 minutes.</p>
    <label className="block font-medium">Code d’activation
      <input className={field} name="activation" required type="password" autoComplete="one-time-code" spellCheck={false} />
    </label>
    <label className="block font-medium">Nouveau mot de passe
      <input className={field} type="password" name="password" required minLength={12} autoComplete="new-password" />
      <span className="mt-1 block text-xs font-normal text-slate-500">12 caractères minimum</span>
    </label>
    <label className="block font-medium">Confirmez votre mot de passe
      <input className={field} type="password" name="confirm" required minLength={12} autoComplete="new-password" />
    </label>
    <p role="alert" className="text-red-700">{message}</p>
    <button className="w-full rounded-lg bg-blue-800 px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={pending}>
      {pending?"Activation en cours…":"Enregistrer mon mot de passe"}
    </button>
  </form>;
}
