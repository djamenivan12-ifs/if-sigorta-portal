"use client";

import {useState} from "react";
import {LockKeyhole} from "lucide-react";

type Hold = {id:string;code:string;source:"direct"|"partner";since:string};

export default function IfAutoReservations({rows,more}:{rows:Hold[];more:boolean}) {
  const [armed,setArmed] = useState<string|null>(null);
  const [pending,setPending] = useState(false);
  const [uncertain,setUncertain] = useState(false);
  const stamp = new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Istanbul",dateStyle:"short",timeStyle:"short"});
  async function handover(id:string) {
    if (pending || uncertain || armed!==id || !/^[0-9a-f]{32}$/.test(id)) return;
    setPending(true);
    try {
      const r=await fetch("/api/admin/if-auto/reservations/"+id+"/release",{
        method:"POST",mode:"same-origin",credentials:"same-origin",redirect:"error",cache:"no-store",
        referrerPolicy:"origin",headers:{"x-request-id":id}
      });
      if (!r.ok || (await r.json()).manual!==true) throw Error();
      window.location.reload();
    } catch {setUncertain(true);setPending(false);}
  }
  return <section className="rounded-2xl border border-slate-200 bg-white p-5">
    <h2 className="flex items-center gap-2 font-semibold text-brand-navy"><LockKeyhole aria-hidden className="size-5"/> Dossiers réservés</h2>
    <p className="mt-2 text-sm leading-6 text-slate-600">Une réservation empêche une seconde prise en charge. Pour traiter le dossier manuellement, libérez-le ici avant de l’affecter à un agent.</p>
    {uncertain && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Reprise à vérifier. Actualisez la page pour contrôler la réservation avant toute autre action.</p>}
    <ul className="mt-3 divide-y divide-slate-100">
      {rows.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="break-all font-semibold text-brand-navy">{row.code}</p>
          <p className="text-xs text-slate-600">{row.source==="direct"?"Direct":"Partenaire"} · {stamp.format(new Date(row.since))} · Istanbul</p>
        </div>
        {armed===row.id ?
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending||uncertain} onClick={()=>setArmed(null)} className="rounded-lg border px-3 py-2 text-sm">Annuler</button>
            <button type="button" disabled={pending||uncertain} onClick={()=>handover(row.id)} className="rounded-lg bg-brand-navy px-3 py-2 text-sm font-semibold text-white">
              {pending?"Vérification…":"Confirmer la reprise manuelle"}
            </button>
          </div> :
          <button type="button" disabled={pending||uncertain} onClick={()=>setArmed(row.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-brand-navy">
            Reprendre manuellement
          </button>}
      </li>)}
    </ul>
    {more && <p className="mt-2 text-sm text-slate-600">Les 50 réservations les plus anciennes sont affichées en premier.</p>}
  </section>;
}
