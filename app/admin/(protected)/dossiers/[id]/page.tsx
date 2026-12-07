import {requestSnapshot} from "@/lib/clients/requestSnapshot";
import { readAll } from "@/lib/supabase/readAll";
import PageFrame from "@/components/admin/pages/PageFrame";
import { listAllUsers } from "@/lib/supabase/listAllUsers";

import { normalizeActivityAction } from "@/lib/activity/normalizeAction";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/requireRole";
import { createServiceClient } from "@/lib/supabase/service";

import AssignAgent from "@/components/admin/requests/AssignAgent";

import NotesSection from "./NotesSection";
import PolicyUploader from "./PolicyUploader";
import RequestActions from "./RequestActions";

type PageProps = {
  params: Promise<{
    id: string;
  }>;
};

type DocumentRow = {
  id: string;
  document_type: string;
  original_file_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number | null;
  uploaded_at: string;
};

type PolicyRow = {
  policy_year: number;
};

type ActivityLogRow = {
  id: string;
  action: string;
  description: string | null;
  user_id: string | null;
  created_at: string;
};

type ActivityLogWithAuthor = ActivityLogRow & {
  author: string;
};

type RequestNoteRow = {
  id: string;
  content: string;
  user_id: string | null;
  created_at: string;
};

type NoteWithAuthor = {
  id: string;
  content: string;
  created_at: string;
  author: string;
};

const documentLabels: Record<string, string> = {
  passport: "Passeport",
  kimlik_front: "Kimlik recto",
  kimlik_back: "Kimlik verso",
  payment_receipt: "Dekont",
  insurance_policy: "Police d’assurance",
  insurance_policy_year_1: "Police d’assurance — Année 1",
  insurance_policy_year_2: "Police d’assurance — Année 2",
};

const statusLabels: Record<
  string,
  {
    label: string;
    className: string;
  }
> = {
  draft: {
    label: "Brouillon",
    className: "bg-slate-100 text-slate-700",
  },

  waiting_payment: {
    label: "Paiement attendu",
    className: "bg-amber-100 text-amber-800",
  },

  payment_review: {
    label: "Paiement à vérifier",
    className: "bg-orange-100 text-orange-800",
  },

  payment_confirmed: {
    label: "Paiement confirmé",
    className: "bg-green-100 text-green-800",
  },

  policy_preparation: {
    label: "Assurance en préparation",
    className: "bg-blue-100 text-blue-800",
  },

  policy_available: {
    label: "Assurance disponible",
    className: "bg-emerald-100 text-emerald-800",
  },

  payment_rejected: {
    label: "Paiement refusé",
    className: "bg-red-100 text-red-800",
  },

  cancelled: {
    label: "Dossier annulé",
    className: "bg-slate-200 text-slate-800",
  },
};

function formatDate(value: string | null) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Istanbul",
  }).format(date);
}

function formatSimpleDate(value: string | null) {
  if (!value) {
    return "—";
  }

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
  }).format(date);
}

function formatFileSize(value: number | null) {
  if (!value) {
    return "—";
  }

  if (value < 1024 * 1024) {
    return `${Math.round(value / 1024)} Ko`;
  }

  return `${(value / (1024 * 1024)).toFixed(2)} Mo`;
}

function getActivityLabel(action: string) {
  action = normalizeActivityAction(action);

  const labels: Record<string, string> = {
    request_created: "Dossier créé",

    payment_uploaded: "Paiement envoyé",

    payment_confirmed: "Paiement confirmé",

    payment_rejected: "Paiement refusé",

    policy_preparation_started: "Préparation de l’assurance commencée",

    request_cancelled: "Dossier annulé",

    policy_uploaded_year_1: "Police année 1 déposée",

    policy_uploaded_year_2: "Police année 2 déposée",

    policy_replaced_year_1: "Police année 1 remplacée",

    policy_replaced_year_2: "Police année 2 remplacée",

    policy_downloaded: "Police téléchargée",

    whatsapp_sent: "Notification WhatsApp envoyée",

    whatsapp_failed: "Échec de la notification WhatsApp",

    client_updated: "Informations du client modifiées",

    note_added: "Note interne ajoutée",

    request_assigned: "Dossier attribué",

    request_unassigned: "Attribution supprimée",
  };

  return labels[action] ?? action.replaceAll("_", " ");
}

function getActivityDotClassName(action: string) {
  if (
    action === "payment_rejected" ||
    action === "request_cancelled" ||
    normalizeActivityAction(action) === "whatsapp_failed"
  ) {
    return "bg-red-500";
  }

  if (
    action === "payment_confirmed" ||
    normalizeActivityAction(action) === "whatsapp_sent" ||
    action.startsWith("policy_uploaded") ||
    action.startsWith("policy_replaced")
  ) {
    return "bg-brand-navy";
  }

  if (action === "policy_preparation_started") {
    return "bg-brand-navy";
  }

  if (action === "payment_uploaded") {
    return "bg-amber-500";
  }

  if (action === "note_added") {
    return "bg-brand-muted";
  }

  if (action === "request_assigned" || action === "request_unassigned") {
    return "bg-brand-soft";
  }

  return "bg-slate-500";
}

async function getUserDisplayName(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
): Promise<string> {
  const { data, error } = await serviceClient.auth.admin.getUserById(userId);

  if (error || !data?.user) {
    return "Utilisateur";
  }

  const user = data.user;

  const firstName = user.user_metadata?.first_name?.toString().trim() ?? "";

  const lastName = user.user_metadata?.last_name?.toString().trim() ?? "";

  const fullName = `${firstName} ${lastName}`.trim();

  if (fullName) {
    return fullName;
  }

  const name = user.user_metadata?.name?.toString().trim();

  if (name) {
    return name;
  }

  return user.email ?? "Utilisateur";
}

export default async function DossierPage({ params }: PageProps) {
  const { user, role } = await requireRole(["agent", "admin"]);

  const { id } = await params;

  const serviceClient = createServiceClient();

  const { data: insuranceRequest, error: requestError } = await serviceClient
    .from("insurance_requests")
    .select(
      `
          id,
          request_code,
 client_snapshot,
          source,
          partner_id,
          status,
          has_kimlik,
          kimlik_number,
          kimlik_expiration_date,
          insurance_start_date,
          passport_number,
          insurance_duration_years,
          policy_start_date,
          policy_end_date,
          calculated_age,
          calculated_price,
          assigned_agent_id,
          assigned_at,
          created_at,
          updated_at,

          partner:partners (
            id,
            code,
            company_name,
            manager_name
          ),

          client:clients (
            id,
            first_name,
            last_name,
            father_name,
            birth_date,
            gender,
            nationality,
            whatsapp_country_code,
            whatsapp_number,
            street,
            building_number,
            apartment_number,

            province:provinces (
              name
            ),

            district:districts (
              name
            ),

            neighborhood:neighborhoods (
              name
            )
          ),

          payment:payments (
            id,
            status,
            expected_amount,
            submitted_at,
            verified_at,
            rejection_reason
          )
        `,
    )
    .eq("id", id)
    .maybeSingle();

  if (requestError) {
    throw new Error(requestError.message);
  }

  if (!insuranceRequest) {
    if (role === "admin") {
      const archived = await serviceClient.from("cancelled_request_archives").select("id").eq("id", id).maybeSingle();
      if (archived.data) redirect(`/admin/archives/${id}`);
    }
    notFound();
  }

  if (
    role === "agent" &&
    insuranceRequest.assigned_agent_id &&
    insuranceRequest.assigned_agent_id !== user.id
  )
    notFound();
  const partnerData = Array.isArray(insuranceRequest.partner)
    ? insuranceRequest.partner[0]
    : insuranceRequest.partner;

  const isPartnerRequest = insuranceRequest.source === "partner";

  /*
   * Liste des agents disponibles
   * pour l’attribution du dossier.
   */
  const { data: usersData, error: usersError } =
    await listAllUsers(serviceClient);

  if (usersError) {
    throw new Error(usersError.message);
  }

  const agents = usersData.users
    .filter((authUser) => {
      const role = authUser.app_metadata?.role;

      return role === "agent" || role === "admin";
    })
    .map((authUser) => {
      const firstName =
        authUser.user_metadata?.first_name?.toString().trim() ?? "";

      const lastName =
        authUser.user_metadata?.last_name?.toString().trim() ?? "";

      const fullName = `${firstName} ${lastName}`.trim();

      const role =
        authUser.app_metadata?.role === "admin"
          ? ("admin" as const)
          : ("agent" as const);

      return {
        id: authUser.id,
        name: fullName || authUser.email || "Agent",
        email: authUser.email ?? "",
        role,
      };
    })
    .sort((first, second) => first.name.localeCompare(second.name, "fr-FR"));

  const currentUserRole: "agent" | "admin" =
    user.app_metadata?.role === "admin" ? "admin" : "agent";

  const canAssign = currentUserRole === "admin";

  const isAssignedToCurrentUser =
    insuranceRequest.assigned_agent_id === user.id;

  const canTreatRequest =
    currentUserRole === "admin" || isAssignedToCurrentUser;

  const shouldClaimBeforeTreatment =
    currentUserRole === "agent" && !insuranceRequest.assigned_agent_id;

  const { data: documentsData, error: documentsError } = await readAll(
    serviceClient
      .from("uploaded_documents")
      .select(
        `
          id,
          document_type,
          original_file_name,
          storage_path,
          mime_type,
          file_size,
          uploaded_at
        `,
      )
      .eq("request_id", id)
      .order("uploaded_at", {
        ascending: true,
      })
      .order("id"),
  );

  if (documentsError) {
    throw new Error(documentsError.message);
  }

  const documents = (documentsData ?? []) as DocumentRow[];

  const { data: policiesData, error: policiesError } = await readAll(
    serviceClient
      .from("insurance_policies")
      .select("policy_year")
      .eq("request_id", id)
      .order("policy_year", {
        ascending: true,
      })
      .order("id"),
  );

  if (policiesError) {
    throw new Error(policiesError.message);
  }

  const existingPolicyYears = Array.from(
    new Set(
      ((policiesData ?? []) as PolicyRow[])
        .map((policy) => Number(policy.policy_year))
        .filter((policyYear) => policyYear === 1 || policyYear === 2),
    ),
  );

  const { data: activityLogsData, error: activityLogsError } = await readAll(
    serviceClient
      .from("activity_logs")
      .select(
        `
          id,
          action,
          description,
          user_id,
          created_at
        `,
      )
      .eq("request_id", id)
      .order("created_at", {
        ascending: false,
      })
      .order("id"),
  );

  if (activityLogsError) {
    throw new Error(activityLogsError.message);
  }

  const activityLogs = (activityLogsData ?? []) as ActivityLogRow[];

  const { data: requestNotesData, error: requestNotesError } = await readAll(
    serviceClient
      .from("request_notes")
      .select(
        `
          id,
          content,
          user_id,
          created_at
        `,
      )
      .eq("request_id", id)
      .order("created_at", {
        ascending: false,
      })
      .order("id"),
  );

  if (requestNotesError) {
    throw new Error(requestNotesError.message);
  }

  const requestNotes = (requestNotesData ?? []) as RequestNoteRow[];

  /*
   * Utilisateurs des notes + historique
   */
  const allUserIds = Array.from(
    new Set(
      [
        ...requestNotes.map((note) => note.user_id),

        ...activityLogs.map((activity) => activity.user_id),
      ].filter((userId): userId is string => Boolean(userId)),
    ),
  );

  const userNames = new Map<string, string>();

  await Promise.all(
    allUserIds.map(async (userId) => {
      const displayName = await getUserDisplayName(serviceClient, userId);

      userNames.set(userId, displayName);
    }),
  );

  const notesWithAuthors: NoteWithAuthor[] = requestNotes.map((note) => ({
    id: note.id,

    content: note.content,

    created_at: note.created_at,

    author: note.user_id
      ? (userNames.get(note.user_id) ?? "Utilisateur")
      : "Système",
  }));

  const activitiesWithAuthors: ActivityLogWithAuthor[] = activityLogs.map(
    (activity) => ({
      ...activity,

      author: activity.user_id
        ? (userNames.get(activity.user_id) ?? "Utilisateur")
        : activity.action === "request_created" ||
            activity.action === "payment_uploaded" ||
            activity.action === "payment_resubmitted" ||
            activity.action === "policy_downloaded"
          ? isPartnerRequest
            ? partnerData?.company_name
              ? `Partenaire — ${partnerData.company_name}`
              : "Partenaire"
            : "Client"
          : "Système",
    }),
  );

  const documentsWithUrls = documents.map((document) => ({
    ...document,
    signedUrl: `/api/admin/requests/${id}/documents/${document.id}`,
  }));

  const client = requestSnapshot(Array.isArray(insuranceRequest.client)
    ? insuranceRequest.client[0]
    : insuranceRequest.client,insuranceRequest.client_snapshot);

  const payment = Array.isArray(insuranceRequest.payment)
    ? insuranceRequest.payment[0]
    : insuranceRequest.payment;

  const status = statusLabels[insuranceRequest.status] ?? {
    label: insuranceRequest.status,

    className: "bg-slate-100 text-slate-700",
  };

  const province = Array.isArray(client?.province)
    ? client.province[0]
    : client?.province;

  const district = Array.isArray(client?.district)
    ? client.district[0]
    : client?.district;

  const neighborhood = Array.isArray(client?.neighborhood)
    ? client.neighborhood[0]
    : client?.neighborhood;

  const address = client
    ? [
        neighborhood?.name,

        client.street,

        client.building_number ? `Bina No: ${client.building_number}` : null,

        client.apartment_number ? `Daire No: ${client.apartment_number}` : null,

        district?.name,

        province?.name,
      ]
        .filter(Boolean)
        .join(", ")
    : "—";

  const insuranceDurationYears: 1 | 2 =
    insuranceRequest.insurance_duration_years === 2 ? 2 : 1;

  const hasKimlik = insuranceRequest.has_kimlik !== false;

  return (
    <PageFrame
      section="Dossiers"
      href="/admin/dossiers"
      detail={true}
      sections={[
        { id: "section-1", label: "Informations du client" },
        { id: "section-2", label: "Identité et assurance" },
        { id: "section-3", label: "Documents" },
        { id: "section-4", label: "Paiement" },
        { id: "section-5", label: "Polices enregistrées" },
        { id: "section-6", label: "Historique" },
        { id: "section-7", label: "Dernière mise à jour" },
      ]}
    >
      <div className="mx-auto w-full min-w-0 max-w-[1500px]">
        <div className="mb-4 flex min-w-0 flex-col gap-2 sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <Link
            href="/admin/dossiers"
            className="inline-flex min-h-10 items-center text-[13px] font-semibold text-brand-navy transition hover:text-brand-navy sm:min-h-0 sm:text-sm"
          >
            ← Retour aux dossiers
          </Link>

          <Link
            href="/admin/dashboard"
            className="inline-flex min-h-10 items-center text-[13px] font-semibold text-brand-navy transition hover:text-brand-navy sm:min-h-0 sm:text-sm"
          >
            Tableau de bord
          </Link>
        </div>

        <header data-admin-page-heading="plain" className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.75rem] sm:p-6 lg:p-8">
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-brand-navy">
                Dossier d’assurance
              </p>

              <h1 className="mt-2 break-all text-2xl font-semibold tracking-[-0.04em] text-brand-navy sm:mt-3 sm:text-3xl lg:text-4xl">
                {insuranceRequest.request_code}
              </h1>

              <p className="mt-2 text-[12px] leading-5 text-slate-500 sm:mt-3 sm:text-sm sm:leading-7">
                Créé le {formatDate(insuranceRequest.created_at)}
              </p>
            </div>

            <span
              className={`inline-flex w-fit max-w-full rounded-full px-3 py-1.5 text-[11px] font-semibold sm:px-4 sm:py-2 sm:text-sm ${status.className}`}
            >
              {status.label}
            </span>
          </div>
        </header>

        <div className="mt-4 grid min-w-0 gap-4 sm:mt-6 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4 sm:space-y-5">
            <section
              className={`min-w-0 rounded-2xl border p-4 sm:rounded-[1.5rem] sm:p-6 ${
                isPartnerRequest
                  ? "border-brand-border bg-brand-ice"
                  : "border-slate-200/80 bg-white"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.14em] text-brand-navy">
                    Source du dossier
                  </p>
                  <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.02em] text-brand-navy sm:mt-2 sm:text-xl">
                    {isPartnerRequest ? "Partenaire" : "Client direct"}
                  </h2>
                </div>

                <span
                  className={`inline-flex w-fit max-w-full rounded-full px-2.5 py-1 text-[10px] font-semibold sm:px-3 sm:py-1.5 sm:text-xs ${
                    isPartnerRequest
                      ? "bg-brand-navy text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {isPartnerRequest ? "Dossier partenaire" : "Dossier direct"}
                </span>
              </div>

              {isPartnerRequest && (
                <dl className="mt-4 grid min-w-0 grid-cols-1 gap-4 border-t border-brand-border pt-4 sm:mt-6 sm:grid-cols-3 sm:gap-5 sm:pt-5">
                  <Information
                    label="Partenaire"
                    value={
                      partnerData?.company_name ?? "Partenaire non disponible"
                    }
                  />
                  <Information
                    label="Code partenaire"
                    value={partnerData?.code ?? "—"}
                  />
                  <Information
                    label="Responsable"
                    value={partnerData?.manager_name ?? "—"}
                  />
                </dl>
              )}
            </section>

            <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.5rem] sm:p-6">
              <h2
                className="text-lg font-semibold tracking-[-0.02em] text-brand-navy sm:text-xl"
                id="section-1"
              >
                Informations du client
              </h2>

              <dl className="mt-4 grid min-w-0 grid-cols-1 gap-4 sm:mt-6 sm:grid-cols-2 sm:gap-5">
                <Information label="Nom" value={client?.last_name} />

                <Information label="Prénom" value={client?.first_name} />

                <Information label="Nom du père" value={client?.father_name} />

                <Information
                  label="Date de naissance"
                  value={client?.birth_date}
                />

                <Information
                  label="Sexe"
                  value={
                    client?.gender === "male"
                      ? "Homme"
                      : client?.gender === "female"
                        ? "Femme"
                        : client?.gender
                  }
                />

                <Information label="Nationalité" value={client?.nationality} />

                <Information
                  label="WhatsApp"
                  value={
                    client
                      ? `${client.whatsapp_country_code}${client.whatsapp_number}`
                      : "—"
                  }
                />
              </dl>

              <div className="mt-4 border-t border-slate-200 pt-4 sm:mt-6 sm:pt-5">
                <p className="text-[12px] text-slate-500 sm:text-sm">Adresse</p>

                <p className="mt-1 break-words text-[13px] font-semibold leading-6 text-brand-navy sm:text-base sm:leading-7">
                  {address || "—"}
                </p>
              </div>
            </section>

            <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.5rem] sm:p-6">
              <h2
                className="text-lg font-semibold tracking-[-0.02em] text-brand-navy sm:text-xl"
                id="section-2"
              >
                Identité et assurance
              </h2>

              <div
                className={`mt-4 min-w-0 rounded-xl px-3 py-3 text-[12px] font-semibold sm:mt-5 sm:px-4 sm:text-sm ${
                  hasKimlik
                    ? "border-brand-border bg-brand-ice text-brand-navy"
                    : "border-blue-200 bg-blue-50 text-blue-700"
                }`}
              >
                {hasKimlik
                  ? "Le client possède déjà un Kimlik."
                  : "Le client effectue sa première demande de Kimlik."}
              </div>

              <dl className="mt-4 grid min-w-0 grid-cols-1 gap-4 sm:mt-6 sm:grid-cols-2 sm:gap-5">
                {hasKimlik ? (
                  <>
                    <Information
                      label="Numéro de Kimlik"
                      value={insuranceRequest.kimlik_number}
                    />

                    <Information
                      label="Expiration du Kimlik"
                      value={formatSimpleDate(
                        insuranceRequest.kimlik_expiration_date,
                      )}
                    />
                  </>
                ) : (
                  <Information
                    label="Date souhaitée de début"
                    value={formatSimpleDate(
                      insuranceRequest.insurance_start_date,
                    )}
                  />
                )}

                <Information
                  label="Numéro du passeport"
                  value={insuranceRequest.passport_number}
                />

                <Information
                  label="Âge retenu"
                  value={`${insuranceRequest.calculated_age} ans`}
                />

                <Information
                  label="Durée"
                  value={`${insuranceDurationYears} an${
                    insuranceDurationYears === 2 ? "s" : ""
                  }`}
                />

                <Information
                  label="Prix"
                  value={`${Number(
                    insuranceRequest.calculated_price,
                  ).toLocaleString("fr-FR")} TL`}
                />
              </dl>
            </section>

            <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.5rem] sm:p-6">
              <h2
                className="text-lg font-semibold tracking-[-0.02em] text-brand-navy sm:text-xl"
                id="section-3"
              >
                Documents
              </h2>

              <div className="mt-4 min-w-0 space-y-3 sm:mt-6">
                {documentsWithUrls.length === 0 ? (
                  <p className="text-slate-500">Aucun document disponible.</p>
                ) : (
                  documentsWithUrls.map((document) => (
                    <article
                      key={document.id}
                      className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4"
                    >
                      <div className="min-w-0">
                        <p className="break-words text-[13px] font-semibold text-slate-900 sm:text-base">
                          {documentLabels[document.document_type] ??
                            document.document_type}
                        </p>

                        <p className="mt-1 break-all text-[12px] text-slate-600 sm:text-sm">
                          {document.original_file_name}
                        </p>

                        <p className="mt-1 text-[10px] text-slate-500 sm:text-xs">
                          {formatFileSize(document.file_size)}
                        </p>
                      </div>

                      {document.signedUrl ? (
                        <a
                          href={document.signedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-xl border border-brand-border bg-brand-ice px-4 py-2 text-center text-[12px] font-semibold text-brand-navy transition hover:bg-brand-ice sm:w-auto sm:min-h-0 sm:text-sm"
                        >
                          Ouvrir
                        </a>
                      ) : (
                        <span className="text-sm text-red-600">
                          Lien indisponible
                        </span>
                      )}
                    </article>
                  ))
                )}
              </div>

              <p className="mt-4 text-[10px] leading-5 text-slate-500 sm:text-xs">
                Les liens sont temporaires et expirent après dix minutes.
              </p>
            </section>

            <NotesSection
              requestId={insuranceRequest.id}
              notes={notesWithAuthors}
            />
          </div>

          <aside className="min-w-0 space-y-4 sm:space-y-5">
            <AssignAgent
              requestId={insuranceRequest.id}
              currentAgentId={insuranceRequest.assigned_agent_id ?? null}
              agents={agents}
              canAssign={canAssign}
              currentUserId={user.id}
              currentUserRole={currentUserRole}
            />

            <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.5rem] sm:p-6">
              <h2
                className="text-lg font-semibold tracking-[-0.02em] text-brand-navy sm:text-xl"
                id="section-4"
              >
                Paiement
              </h2>

              <dl className="mt-4 space-y-4 sm:mt-6 sm:space-y-5">
                <Information label="Statut" value={payment?.status} />

                <Information
                  label="Montant attendu"
                  value={
                    payment
                      ? `${Number(payment.expected_amount).toLocaleString(
                          "fr-FR",
                        )} TL`
                      : "—"
                  }
                />

                <Information
                  label="Soumis le"
                  value={formatDate(payment?.submitted_at ?? null)}
                />

                <Information
                  label="Vérifié le"
                  value={formatDate(payment?.verified_at ?? null)}
                />
              </dl>

              {payment?.rejection_reason && (
                <div className="mt-4 break-words rounded-xl bg-red-50 px-3 py-3 text-[12px] leading-5 text-red-700 sm:mt-5 sm:px-4 sm:text-sm sm:leading-6">
                  Motif du refus : {payment.rejection_reason}
                </div>
              )}
            </section>

            {!canTreatRequest && (
              <section className="min-w-0 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:rounded-[1.5rem] sm:p-6">
                <p className="text-xs font-black uppercase tracking-[0.14em] text-amber-700">
                  Traitement verrouillé
                </p>

                <h2 className="mt-2 text-lg font-semibold tracking-[-0.02em] text-amber-900 sm:text-xl">
                  {shouldClaimBeforeTreatment
                    ? "Prenez d’abord ce dossier en charge"
                    : "Ce dossier est attribué à un autre responsable"}
                </h2>

                <p className="mt-2 text-[12px] leading-5 text-amber-800 sm:text-sm sm:leading-6">
                  {shouldClaimBeforeTreatment
                    ? "Vous pouvez consulter les informations du dossier, mais les actions de traitement restent bloquées tant que vous n’avez pas cliqué sur « Prendre en charge ce dossier » dans la section Responsable."
                    : "Vous pouvez consulter ce dossier, mais vous ne pouvez pas effectuer d’action de traitement tant qu’il reste attribué à un autre responsable."}
                </p>
              </section>
            )}

            {canTreatRequest && (
              <>
                <RequestActions
                  requestId={insuranceRequest.id}
                  currentStatus={insuranceRequest.status}
                  paymentId={payment?.id}
                  paymentSubmittedAt={payment?.submitted_at ?? null}
                />

                {(insuranceRequest.status === "policy_preparation" ||
                  insuranceRequest.status === "policy_available") && (
                  <PolicyUploader
                    requestId={insuranceRequest.id}
                    insuranceDurationYears={insuranceDurationYears}
                    existingPolicyYears={existingPolicyYears}
                    hasKimlik={hasKimlik}
                    kimlikExpirationDate={
                      insuranceRequest.kimlik_expiration_date ?? null
                    }
                    requestedStartDate={
                      insuranceRequest.insurance_start_date ?? null
                    }
                    policyStartDate={insuranceRequest.policy_start_date ?? null}
                    policyEndDate={insuranceRequest.policy_end_date ?? null}
                  />
                )}
              </>
            )}

            <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.5rem] sm:p-6">
              <h2
                className="text-lg font-semibold text-brand-navy"
                id="section-5"
              >
                Polices enregistrées
              </h2>

              {existingPolicyYears.length > 0 ? (
                <div className="mt-4 space-y-2">
                  {existingPolicyYears.map((policyYear) => (
                    <div
                      key={policyYear}
                      className="min-w-0 break-words rounded-xl border border-brand-border bg-brand-ice px-3 py-3 text-[12px] font-semibold text-brand-navy sm:px-4 sm:text-sm"
                    >
                      ✓ Police année {policyYear}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 break-words text-[12px] leading-5 text-slate-600 sm:text-sm sm:leading-6">
                  Aucune police n’est encore enregistrée.
                </p>
              )}
            </section>

            <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.5rem] sm:p-6">
              <div className="flex min-w-0 items-center justify-between gap-3">
                <h2
                  className="text-lg font-semibold text-brand-navy"
                  id="section-6"
                >
                  Historique
                </h2>

                {activitiesWithAuthors.length > 0 && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                    {activitiesWithAuthors.length}
                  </span>
                )}
              </div>

              {activitiesWithAuthors.length === 0 ? (
                <p className="mt-4 text-sm leading-6 text-slate-600">
                  Aucune activité n’est encore enregistrée pour ce dossier.
                </p>
              ) : (
                <div className="mt-6">
                  {activitiesWithAuthors.map((activity, index) => {
                    const isLast = index === activitiesWithAuthors.length - 1;

                    return (
                      <div
                        key={activity.id}
                        className="relative flex min-w-0 gap-3 sm:gap-4"
                      >
                        <div className="flex w-4 shrink-0 flex-col items-center">
                          <span
                            className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ring-4 ring-white ${getActivityDotClassName(
                              activity.action,
                            )}`}
                          />

                          {!isLast && (
                            <div className="min-h-16 w-px flex-1 bg-slate-200" />
                          )}
                        </div>

                        <div
                          className={`min-w-0 flex-1 ${!isLast ? "pb-6" : ""}`}
                        >
                          <p className="break-words text-[12px] font-semibold text-slate-900 sm:text-sm">
                            {getActivityLabel(activity.action)}
                          </p>

                          {activity.description && (
                            <p className="mt-1 break-words text-[12px] leading-5 text-slate-600 sm:text-sm sm:leading-6">
                              {activity.description}
                            </p>
                          )}

                          <p className="mt-2 break-words text-[10px] font-semibold text-slate-500 sm:text-xs">
                            {activity.author}
                          </p>

                          <p className="mt-1 text-[10px] leading-4 text-slate-400 sm:text-xs sm:leading-5">
                            {formatDate(activity.created_at)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:rounded-[1.5rem] sm:p-6">
              <h2
                className="text-lg font-semibold text-brand-navy"
                id="section-7"
              >
                Dernière mise à jour
              </h2>

              <p className="mt-3 break-words text-[12px] leading-5 text-slate-600 sm:text-sm sm:leading-6">
                {formatDate(insuranceRequest.updated_at)}
              </p>
            </section>
          </aside>
        </div>
      </div>
    </PageFrame>
  );
}

type InformationProps = {
  label: string;
  value?: string | number | null;
};

function Information({ label, value }: InformationProps) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-slate-500 sm:text-sm">{label}</dt>

      <dd className="mt-1 break-words text-[13px] font-semibold leading-5 text-brand-navy sm:text-base sm:leading-6">
        {value === null || value === undefined || value === "" ? "—" : value}
      </dd>
    </div>
  );
}
