import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedUser } from "@/lib/auth/getVerifiedUser";
import { createServiceClient } from "@/lib/supabase/service";
import { isSmartMailId, paymentReviewPath, receiptOperationKey } from "@/lib/insurance/smartMail";
import ConfirmPayment from "./ConfirmPayment";

export const metadata = { robots: { index: false, follow: false }, title: "Confirmation du paiement | IF Sigorta" };

export default async function PaymentReviewPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { data: { user }, error: authError } = await getVerifiedUser();
  if (!user || authError) {
    if (!isSmartMailId(eventId)) redirect("/admin/connexion");
    redirect("/admin/connexion?next=" + encodeURIComponent(paymentReviewPath(eventId)));
  }
  if (user.app_metadata?.role !== "admin") redirect("/admin/acces-refuse");

  const db = createServiceClient();
  let review: { requestId: string; requestCode: string; paymentId: string; submittedAt: string; amount: number } | null = null;
  let requestId: string | null = null;
  let unavailable = false;
  try {
    if (isSmartMailId(eventId)) {
      const { data: event, error: eventError } = await db.from("notification_outbox")
        .select("request_id,event_key").eq("id", eventId).eq("template", "payment_admin").maybeSingle();
      if (eventError) throw eventError;
      if (event && isSmartMailId(event.request_id)) {
        requestId = event.request_id;
        const key = receiptOperationKey(requestId, event.event_key);
        if (key) {
          const { data: operation, error: operationError } = await db.from("workflow_operations")
            .select("created_at").eq("request_id", requestId).eq("operation_key", key).maybeSingle();
          if (operationError) throw operationError;
          if (operation) {
            const [dossier, payment] = await Promise.all([
              db.from("insurance_requests").select("request_code,status").eq("id", requestId).maybeSingle(),
              db.from("payments").select("id,submitted_at,expected_amount,status")
                .eq("request_id", requestId).eq("submitted_at", operation.created_at).maybeSingle(),
            ]);
            if (dossier.error || payment.error) throw Error("Lecture indisponible.");
            const amount = Number(payment.data?.expected_amount);
            if (dossier.data?.status === "payment_review" && payment.data?.status === "submitted" &&
              isSmartMailId(payment.data.id) && typeof payment.data.submitted_at === "string" &&
              Number.isFinite(amount) && amount >= 0) {
              review = { requestId, requestCode: dossier.data.request_code, paymentId: payment.data.id,
                submittedAt: payment.data.submitted_at, amount };
            }
          }
        }
      }
    }
  } catch {
    unavailable = true;
  }
  return <main className="min-h-screen bg-brand-ice px-4 py-10">
    <section className="mx-auto max-w-lg space-y-5 rounded-2xl bg-white p-6 shadow-sm">
      <p className="font-black text-brand-navy">IF SIGORTA · Smart Mail</p>
      <h1 className="text-2xl font-bold text-brand-navy">Confirmation du paiement</h1>
      {review ? <ConfirmPayment {...review} /> : <p role="status" className="text-slate-700">
        {unavailable ? "Vérification indisponible. Réessayez plus tard." : "Ce lien ne correspond plus à un paiement à vérifier. Aucun paiement n’a été modifié."}
      </p>}
      <Link className="block text-sm font-semibold underline text-brand-navy" href={requestId ? "/admin/dossiers/" + requestId : "/admin/dashboard"}>
        {requestId ? "Consulter le dossier et son justificatif" : "Accéder au tableau de bord"}
      </Link>
    </section>
  </main>;
}
