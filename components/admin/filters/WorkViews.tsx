"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";
import { MAX_SAVED_VIEWS, readSavedViews, savedFilters, viewUrl, type SavedView, type ViewArea } from "@/lib/admin/savedViews";

const changeEvent = "if-work-views-changed";
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(changeEvent, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(changeEvent, callback); };
}
const labels: Record<string, string> = { q: "Recherche", status: "Statut", agent: "Agent", source: "Origine", duration: "Durée", nationality: "Nationalité", dateFrom: "Depuis", dateTo: "Jusqu’au" };
const values: Record<string, string> = { draft: "Brouillon", waiting_payment: "Paiement attendu", payment_review: "Paiement à vérifier", payment_confirmed: "Paiement confirmé", policy_preparation: "En préparation", policy_available: "Assurance disponible", payment_rejected: "Paiement refusé", cancelled: "Annulé", me: "Moi", unassigned: "Non attribué", direct: "Direct", partner: "Partenaire", review: "À vérifier", confirmed: "Confirmé", rejected: "Refusé" };

export default function WorkViews({ area, userId, current, agentNames = {} }: { area: ViewArea; userId: string; current: Record<string, string>; agentNames?: Record<string, string> }) {
  const storageKey = `if-work-views:v1:${userId}:${area}`;
  const raw = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(storageKey) ?? ""; } catch { return ""; } }, () => "");
  const views = readSavedViews(area, raw);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const inputId = useId();
  const filters = savedFilters(area, current);
  const active = Object.entries(current).filter(([key, value]) => labels[key] && value);
  const presets: SavedView[] = area === "dossiers" ? [
    { name: "Mes dossiers", filters: { agent: "me" } },
    { name: "Non attribués", filters: { agent: "unassigned" } },
    { name: "Paiements à vérifier", filters: { status: "payment_review" } },
    { name: "À préparer", filters: { status: "payment_confirmed" } },
    { name: "En préparation", filters: { status: "policy_preparation" } },
  ] : [
    { name: "À vérifier", filters: { status: "review" } },
    { name: "Confirmés", filters: { status: "confirmed" } },
    { name: "Refusés", filters: { status: "rejected" } },
  ];
  function persist(next: SavedView[], success: string) {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); window.dispatchEvent(new Event(changeEvent)); setMessage(success); return true; }
    catch { setMessage("Le navigateur ne permet pas d’enregistrer ces filtres. Les raccourcis restent utilisables."); return false; }
  }
  return <section aria-label="Vues de travail" className="my-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <h2 className="text-base font-semibold text-brand-navy">Vues de travail</h2>
    <p className="mt-1 text-xs text-slate-500">Un raccourci remplace les filtres actuels et revient à la première page.</p>
    <nav aria-label="Filtres rapides" className="mt-3 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
      <Link href={viewUrl(area, {})} className="inline-flex min-h-11 shrink-0 items-center rounded-xl border px-3 text-sm font-semibold">Tout afficher</Link>
      {presets.map(view => <Link key={view.name} href={viewUrl(area, view.filters)} aria-current={JSON.stringify(Object.entries(filters).sort()) === JSON.stringify(Object.entries(view.filters).sort()) && !current.q ? "page" : undefined} className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-slate-200 bg-brand-ice px-3 text-sm font-semibold text-brand-navy aria-[current=page]:border-brand-navy aria-[current=page]:bg-brand-lime">{view.name}</Link>)}
    </nav>
    {active.length > 0 && <div className="mt-4 border-t border-slate-200 pt-3"><p className="mb-2 text-xs font-semibold text-slate-500">Filtres actifs — cliquez pour retirer</p><div className="flex flex-wrap gap-2">{active.map(([key, value]) => {
      const remaining = Object.fromEntries(active.filter(([entry]) => entry !== key));
      const label = key === "agent" ? agentNames[value] ?? values[value] ?? "Agent sélectionné" : key === "duration" ? `${value} an(s)` : values[value] ?? value;
      return <Link key={key} href={viewUrl(area, remaining)} aria-label={`Retirer le filtre ${labels[key]} : ${label}`} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl bg-slate-100 px-3 text-xs text-slate-700"><span className="break-all">{labels[key]} : {label}</span><span aria-hidden>×</span></Link>;
    })}</div></div>}
    <details className="mt-4 border-t border-slate-200 pt-3">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-brand-navy">Mes vues enregistrées ({views.length})</summary>
      <p className="mt-1 text-xs leading-5 text-slate-500">Conservées pour ce compte sur ce navigateur. La recherche libre n’est pas enregistrée. Les dates restent fixes. Appliquez d’abord vos filtres dans le formulaire ci-dessous.</p>
      {views.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{views.map((view, index) => <li key={`${index}-${view.name}`} className="flex max-w-full rounded-xl border border-slate-200"><Link href={viewUrl(area, view.filters)} className="inline-flex min-h-11 items-center break-all px-3 text-sm font-medium">{view.name}</Link><button type="button" onClick={() => persist(views.filter((_, i) => i !== index), "Vue supprimée.")} aria-label={`Supprimer la vue ${view.name}`} className="min-h-11 min-w-11 border-l text-slate-500">×</button></li>)}</ul>}
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        if (!name.trim() || !Object.keys(filters).length) return;
        if (views.some(view => view.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase())) { setMessage("Ce nom existe déjà. Choisissez un autre nom."); return; }
        if (views.length >= MAX_SAVED_VIEWS) { setMessage("Vous pouvez conserver 8 vues. Supprimez-en une pour continuer."); return; }
        if (persist([...views, { name: name.trim(), filters }], "Vue enregistrée.")) setName("");
      }}>
        <label htmlFor={inputId} className="min-w-0 basis-full sm:basis-auto sm:flex-1 text-xs text-slate-600">Nom de la vue<input id={inputId} value={name} onChange={event => setName(event.target.value)} maxLength={40} placeholder="Ex. Mes dossiers à préparer" className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm" /></label>
        <button disabled={!name.trim() || !Object.keys(filters).length} className="min-h-11 rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Enregistrer les filtres</button>
      </form>
      <p role="status" className="mt-2 text-xs text-slate-600">{message}</p>
    </details>
  </section>;
}
