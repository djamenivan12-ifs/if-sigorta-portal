import {nextRequestAction,missingRequestDocuments} from "@/lib/admin/requestGuidance";
import {waitLabel} from "@/lib/dashboard/model";
export default function RequestGuidance({status,hasKimlik,documentTypes,age,agent,mustClaim}:{status:string;hasKimlik:boolean;documentTypes:string[];age:number|null;agent:string;mustClaim:boolean}) {
 const action=nextRequestAction(status,mustClaim),missing=missingRequestDocuments(documentTypes,hasKimlik);
 const active=["payment_review","payment_confirmed","policy_preparation"].includes(status);
 const labels:Record<string,string>={passport:"Passeport",kimlik_front:"Kimlik recto",kimlik_back:"Kimlik verso"};
 return <section aria-label="Résumé du traitement" className="mt-4 grid gap-4 rounded-2xl border border-brand-border bg-brand-ice p-5 sm:mt-6 lg:grid-cols-[1fr_auto]">
 <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Prochaine étape</p><h2 className="mt-1 text-xl font-semibold">{action.title}</h2><p className="mt-2 text-sm text-slate-600">{action.description}</p><a href={action.href} className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-4 text-sm font-semibold text-white">Accéder à l’étape →</a></div>
 <div className="space-y-2 text-sm"><p><span className="text-slate-500">Responsable : </span><strong>{agent}</strong></p>
 {active&&<p className={age!==null&&age>=30?"font-semibold text-amber-900":"text-slate-600"}>Sans progression : {waitLabel(age)}</p>}
 <p className={missing.length?"text-amber-900":"text-emerald-800"}>{missing.length?`Pièces à vérifier : ${missing.map(t=>labels[t]).join(", ")}`:"✓ Pièces d’identité présentes"}</p>
 </div></section>;
}
