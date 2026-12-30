import PageFrame from "@/components/admin/pages/PageFrame";
import Link from "next/link";
import IfAutoReservations from "@/components/IfAutoReservations";
import { requireRole } from "@/lib/auth/requireRole";
import { getIfAutoOverview } from "@/lib/cloudflare/server";
import { ArrowRight, Bot, Building2, Clock3, Inbox, LockKeyhole, RefreshCw, UserRound } from "lucide-react";

export const dynamic = "force-dynamic";

const reasons = [
  ["assigned", "Déjà confiés à un membre de l’équipe"],
  ["policy", "Assureur choisi ou police existante"],
  ["payment", "Montant ou validation à vérifier"],
  ["refund", "Remboursement enregistré, même annulé"],
  ["inactivePartner", "Accès partenaire inactif ou absent"],
  ["outsideWindow", "Hors de la période d’observation ou dossier modifié"],
] as const;

export default async function IfAutoPage() {
  await requireRole(["admin"]);
  const state = await getIfAutoOverview();
  const observing = state?.enabled && state.workerReady;
  const time = state && new Intl.DateTimeFormat("fr-FR", {
    dateStyle:"short", timeStyle:"medium", timeZone:"Europe/Istanbul",
  }).format(new Date(state.observedAt));
  return (
    <PageFrame section="IF AUTO" href="/admin/if-auto">
      <div className="mx-auto w-full min-w-0 max-w-[1400px] space-y-5">
        <header data-admin-page-heading="plain" className="text-brand-navy">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <span className="rounded-2xl bg-brand-lime p-3 text-brand-navy"><Bot aria-hidden className="size-8"/></span>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest">Skyline · Suivi des dossiers</p>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight">IF AUTO</h1>
              </div>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-950">
              <LockKeyhole aria-hidden className="size-4"/> Émission verrouillée
            </span>
          </div>
          <p className="mt-4 max-w-3xl text-sm leading-6">
            {state?.automatic ? "IF AUTO réserve les nouveaux dossiers admissibles dès la confirmation du paiement." : "Les nouvelles réservations automatiques sont suspendues."}
            {" "}Aucun achat, devis ou envoi de dossier à Skyline.
          </p>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-brand-navy">Paiements confirmés en attente de préparation</h2>
            {state && <p className="mt-1 text-xs text-slate-600">Relevé du <time dateTime={state.observedAt}>{time}</time> · Heure d’Istanbul</p>}
          </div>
          <a href="/admin/if-auto" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy hover:bg-slate-50">
            <RefreshCw aria-hidden className="size-4"/> Actualiser
          </a>
        </div>
        {!state ? (
          <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
            Les compteurs sont indisponibles. Continuez le traitement manuel dans la rubrique Dossiers.
          </p>
        ) : <>
          <section className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-brand-navy">Réservation automatique</h2>
              <p className="mt-2 text-sm font-semibold text-slate-800">{state.automatic?"Activée en préproduction":"Suspendue"} · {state.reserved} {state.reserved===1?"dossier réservé":"dossiers réservés"}</p>
              <p className="mt-1 text-sm text-slate-600">Les réservations existantes restent protégées après un arrêt.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-brand-navy">Connexion Skyline</h2>
              <p className="mt-2 text-sm font-semibold text-slate-800">{state.skyline
                ? (state.skyline.outcome==="verified_closed"?"Connexion vérifiée · Session fermée":"Connexion non confirmée · Session fermée")
                : "Aucune vérification enregistrée"}</p>
              <p className="mt-1 text-sm text-slate-600">{state.skyline
                ? "Dernier contrôle le "+new Date(state.skyline.checkedAt).toLocaleString("fr-FR",{timeZone:"Europe/Istanbul"})+" · Istanbul"
                : "La connexion supervisée se fait sur le poste de l’opérateur."}</p>
            </div>
          </section>
          {state.reserved>0 && <IfAutoReservations rows={state.holds} more={state.more}/>}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              { title:"Dossiers au total", value:state.confirmed, icon:Inbox },
              { title:"Dossiers directs suivis", value:state.direct, icon:UserRound },
              { title:"Dossiers partenaires suivis", value:state.partner, icon:Building2 },
              { title:"Traitement manuel", value:state.confirmed-state.queuedJobCount-state.reserved, icon:Clock3 },
            ].map(({title,value,icon:Icon})=>(
              <article key={title} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <Icon aria-hidden className="mb-3 size-5 text-slate-500"/>
                <p className="text-sm font-medium text-slate-600">{title}</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums text-brand-navy">{value}</p>
              </article>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-3">
              <h2 className="font-semibold text-brand-navy">Motifs d’exclusion</h2>
              <p className="mt-1 text-sm text-slate-600">Chaque dossier hors observation est compté une seule fois.</p>
              <dl className="mt-4 divide-y divide-slate-100 text-sm">
                {reasons.map(([key,label])=>(
                  <div key={key} className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-slate-700">{label}</dt>
                    <dd className="font-semibold tabular-nums text-brand-navy">{state.manual[key]}</dd>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-slate-700">Reprise manuelle confirmée</dt>
                  <dd className="font-semibold tabular-nums text-brand-navy">{state.handovers}</dd>
                </div>
              </dl>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
              <h2 className="font-semibold text-brand-navy">File d’observation</h2>
              <p className="mt-3 text-3xl font-semibold tabular-nums text-brand-navy">{state.queuedJobCount}</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">{observing
                ? "Seuls les dossiers admissibles en attente figurent ici. Les dossiers déjà réservés sont comptés séparément."
                : "La collecte est arrêtée. Les anciens paiements resteront hors de la file à la prochaine ouverture."}</p>
              <dl className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm text-slate-700">
                {[
                  ["Observation autorisée", state.enabled ? "Oui" : "Non"],
                  ["Collecteur prêt", state.workerReady ? "Oui" : "Non"],
                  ["Version des réglages", state.revision],
                ].map(([name,value])=>(
                  <div key={name} className="flex justify-between gap-3">
                    <dt>{name}</dt><dd className="font-semibold text-brand-navy">{value}</dd>
                  </div>
                ))}
              </dl>
              <Link href="/admin/dossiers?status=payment_confirmed" prefetch={false}
                className="mt-6 inline-flex items-center justify-center gap-3 rounded-xl bg-brand-lime px-4 py-3 text-sm font-semibold text-brand-navy">
                Voir les dossiers payés <ArrowRight aria-hidden className="size-4"/>
              </Link>
            </section>
          </div>
        </>}
      </div>
    </PageFrame>
  );
}
