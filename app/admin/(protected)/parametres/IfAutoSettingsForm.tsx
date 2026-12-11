"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bot } from "lucide-react";

type Settings = { enabled: boolean; revision: number; updatedAt: string; workerReady: boolean; canManage: boolean };

export default function IfAutoSettingsForm() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const locked = useRef(false);
  const reload = useCallback(async () => {
    setBusy(true); setError(""); setSettings(null);
    try {
      const res = await fetch("/api/admin/settings/if-auto", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok || !body.success) throw Error(body.error || "Réglages indisponibles.");
      setSettings(body);
    } catch (e) { setError(e instanceof Error ? e.message : "Réglages indisponibles."); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings/if-auto", { cache: "no-store" })
      .then(async res => {
        const body = await res.json();
        if (!res.ok || !body.success) throw Error(body.error || "Réglages indisponibles.");
        if (!cancelled) setSettings(body);
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : "Réglages indisponibles."); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, []);

  async function change(enabled: boolean) {
    if (!settings?.canManage || locked.current || busy || settings.enabled === enabled) return;
    locked.current = true; setBusy(true); setError("");
    try {
      const res = await fetch("/api/admin/settings/if-auto", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, revision: settings.revision }) });
      const body = await res.json();
      if (!res.ok || !body.success) throw Error(body.error || "Modification non confirmée.");
      setSettings(body);
    } catch (e) {
      setSettings(null);
      setError(e instanceof Error ? e.message : "Résultat incertain. Rechargez les paramètres.");
    } finally { locked.current = false; setBusy(false); }
  }

  return <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
    <div className="flex flex-wrap items-center gap-4">
      <div className="rounded-xl bg-brand-navy p-3 text-brand-lime"><Bot aria-hidden="true" className="h-7 w-7" /></div>
      <div className="flex-1"><p className="text-xl font-bold text-brand-navy">IF AUTO</p><p className="text-sm text-slate-500">Agent automatisé · Skyline</p></div>
      <button type="button" role="switch" aria-label="Autorisation IF AUTO" aria-checked={settings?.enabled ?? false}
        disabled={busy || !settings?.canManage} onClick={() => void change(!settings?.enabled)}
        className={"min-w-20 rounded-full px-5 py-3 font-bold disabled:opacity-50 " + (settings?.enabled ? "bg-brand-lime text-brand-navy" : "bg-slate-200 text-slate-700")}>
        {settings ? settings.enabled ? "ON" : "OFF" : "—"}
      </button>
    </div>
    <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-700">
      {settings && <><p>Autorisation : <strong>{settings.enabled ? "Activée" : "Désactivée"}</strong></p>
        <p>Moteur : <strong>{settings.workerReady ? "Disponible" : "Non connecté"}</strong></p>
        <p>Traitement : <strong>{settings.enabled && settings.workerReady ? "Automatique" : "Manuel — agents et administrateurs"}</strong></p>
        {!settings.canManage && <p>Seul l’administrateur principal configuré peut modifier ce réglage.</p>}
      </>}
      <p className="text-slate-500">L’autorisation est enregistrée, mais aucun achat automatique ne sera lancé tant que le moteur n’a pas été validé et raccordé.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!settings && <button type="button" disabled={busy} onClick={() => void reload()} className="rounded-lg border px-3 py-2 disabled:opacity-50">{busy ? "Chargement…" : "Recharger"}</button>}
    </div>
  </div>;
}
