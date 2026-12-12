import PageFrame from "@/components/admin/pages/PageFrame";
import { requireRole } from "@/lib/auth/requireRole";
import { Activity, Bot, Clock, FileCheck2, LockKeyhole, ShieldCheck, WalletCards } from "lucide-react";

// Presentation-only release. No IF AUTO database access, API calls,
// environment secrets, job assignment or purchase capability.
const milestones = [
  { title: "Infrastructure de test", description: "Cloudflare, navigateur et Supabase de préproduction.", status: "Testée", ready: true },
  { title: "Sécurité financière", description: "Réservation exclusive, contrôle des conflits et simulation de débit.", status: "Testée en simulation", ready: true },
  { title: "Contrats PDF", description: "Récupération fictive et contrôle local ; modèles réels à valider.", status: "À valider sur Skyline", ready: false },
  { title: "Émission réelle", description: "Pilote supervisé, preuve du débit et intégration opérationnelle.", status: "En attente", ready: false },
];

export default async function IfAutoPage() {
  await requireRole(["admin"]);
  return (
    <PageFrame section="IF AUTO" href="/admin/if-auto" sections={[
      {id:"overview",label:"Vue d’ensemble"},{id:"activity",label:"Activité"},{id:"readiness",label:"Mise en service"}
    ]}>
      <div className="mx-auto w-full min-w-0 max-w-[1500px] space-y-5 sm:space-y-6">
        <header id="overview" data-admin-page-heading="plain" className="overflow-hidden rounded-2xl bg-brand-navy p-5 text-white sm:rounded-[1.75rem] sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="shrink-0 rounded-2xl bg-brand-lime p-3 text-brand-navy"><Bot aria-hidden="true" className="h-8 w-8" /></div>
              <div><p className="text-xs font-bold uppercase tracking-widest text-brand-lime">Automatisation · Skyline</p><h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">IF AUTO</h1></div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <button type="button" role="switch" aria-label="Activation IF AUTO verrouillée" aria-checked={false} aria-describedby="if-auto-lock" disabled className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-3 text-sm font-bold text-white/80"><LockKeyhole aria-hidden="true" className="h-4 w-4" /> OFF</button>
              <span className="text-xs text-white/70">Activation verrouillée</span>
            </div>
          </div>
          <p className="mt-6 max-w-3xl text-sm leading-6 text-white/80">Le futur agent d’émission et de récupération des contrats. Cette interface est disponible en lecture seule ; le moteur réel n’est pas connecté.</p>
        </header>
        <section id="if-auto-lock" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5" aria-label="Sécurité">
          <ShieldCheck aria-hidden="true" className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
          <div><h2 className="font-semibold text-amber-900">Mode désactivé · traitement manuel maintenu</h2><p className="mt-1 text-sm leading-6 text-amber-900/80">Aucune souscription, réservation de dossier, dépense ou notification automatique ne peut être déclenchée depuis cet écran. Les agents continuent à traiter les dossiers comme d’habitude.</p></div>
        </section>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {label:"Dossiers automatiques",icon:Activity},
            {label:"Contrats émis",icon:FileCheck2},
            {label:"Coûts d’émission",icon:WalletCards},
            {label:"Temps moyen",icon:Clock}
          ].map(({label,icon:Icon})=>(
            <article key={label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <Icon aria-hidden="true" className="h-5 w-5 text-slate-400" /><p className="mt-3 text-xs font-medium text-slate-500 sm:text-sm">{label}</p><p className="mt-1 text-2xl font-semibold text-brand-navy">—</p><p className="mt-1 text-xs text-slate-500">Non raccordé</p>
            </article>
          ))}
        </section>
        <section id="activity" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-brand-navy">Historique des traitements</h2>
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
            <Activity aria-hidden="true" className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-3 font-semibold text-brand-navy">Historique non connecté</p><p className="mt-1 text-sm text-slate-500">Les traitements réels apparaîtront ici après la mise en service. Les données de test ne sont pas affichées comme des assurances réelles.</p>
          </div>
        </section>
        <section id="readiness" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-brand-navy">Préparation de la mise en service</h2><p className="mt-1 text-sm text-slate-500">État de préparation au 12 décembre 2026 · synthèse de développement, pas une surveillance en direct.</p>
          <div className="mt-4 divide-y divide-slate-100">
            {milestones.map(item=><div key={item.title} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="font-semibold text-brand-navy">{item.title}</p><p className="mt-1 text-sm text-slate-500">{item.description}</p></div><span className={"rounded-full px-3 py-1 text-xs font-semibold "+(item.ready?"bg-emerald-50 text-emerald-800":"bg-amber-50 text-amber-800")}>{item.status}</span></div>)}
          </div>
        </section>
      </div>
    </PageFrame>
  );
}
