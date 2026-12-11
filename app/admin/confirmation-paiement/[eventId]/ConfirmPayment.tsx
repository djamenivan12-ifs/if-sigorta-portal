"use client";
import { useRef, useState } from "react";

type Props = { requestId: string; requestCode: string; paymentId: string; submittedAt: string; amount: number };

export default function ConfirmPayment({ requestId, requestCode, paymentId, submittedAt, amount }: Props) {
  const operation = useRef<string | null>(null);
  const inFlight = useRef(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    if (!checked || done || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      operation.current ??= crypto.randomUUID();
      const response = await fetch("/api/admin/requests/" + requestId + "/status", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm_payment", paymentId, paymentSubmittedAt: submittedAt, operationId: operation.current }),
      });
      const result = await response.json();
      if (!response.ok || !result.success || result.status !== "payment_confirmed") {
        throw Error(result.error || "La confirmation a échoué. Vérifiez le dossier.");
      }
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Résultat incertain. Vérifiez le dossier avant toute relance.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return <div className="space-y-4">
    <div className="rounded-xl bg-brand-ice p-4">
      <p>Dossier : <strong>{requestCode}</strong></p>
      <p>Montant attendu : <strong>{new Intl.NumberFormat("fr-FR", { style: "currency", currency: "TRY" }).format(amount)}</strong></p>
    </div>
    {done ? <p role="status" className="font-semibold text-green-700">Paiement confirmé. Le dossier est prêt pour la préparation de l’assurance.</p> : <>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" className="mt-1" checked={checked} disabled={busy} onChange={e => setChecked(e.target.checked)} />
        J’ai vérifié le justificatif et constaté la réception effective du montant attendu.
      </label>
      <button type="button" disabled={!checked || busy} onClick={() => void confirm()} className="w-full rounded-xl bg-brand-lime p-3 font-bold text-brand-navy disabled:opacity-50">
        {busy ? "Validation en cours…" : "Confirmer le paiement"}
      </button>
    </>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}
