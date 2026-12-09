import {ProviderError} from "@/lib/notifications/providerError";
type PreferredLanguage =
  | "fr"
  | "en"
  | "tr";

type SendWhatsAppMessageParams = {
  eventId?: string;
  phoneNumber: string;
  matricule: string;
  firstName?: string;
  preferredLanguage?: string | null;
};

type SendPartnerWhatsAppMessageParams = {
  eventId?: string;
  phoneNumber: string;
  partnerName: string;
  clientName: string;
  matricule: string;
};

function normalizeLanguage(
  language?: string | null,
): PreferredLanguage {
  const normalized =
    language
      ?.trim()
      .toLowerCase();

  if (
    normalized === "en" ||
    normalized === "english"
  ) {
    return "en";
  }

  if (
    normalized === "tr" ||
    normalized === "turkish" ||
    normalized === "türkçe" ||
    normalized === "turkce"
  ) {
    return "tr";
  }

  return "fr";
}

function getTemplateName(
  language: PreferredLanguage,
): string {
  if (language === "en") {
    return "insurance_available_en";
  }

  if (language === "tr") {
    return "insurance_available_tr";
  }

  return "insurance_available_fr";
}

export async function sendWhatsAppMessage({
  phoneNumber,
  eventId,
  matricule,
  firstName,
  preferredLanguage,
}: SendWhatsAppMessageParams) {
  const accessToken =
    process.env.WHATSAPP_ACCESS_TOKEN;

  const phoneNumberId =
    process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!accessToken) {
    throw new Error(
      "WHATSAPP_ACCESS_TOKEN est absent dans .env.local",
    );
  }

  if (!phoneNumberId) {
    throw new Error(
      "WHATSAPP_PHONE_NUMBER_ID est absent dans .env.local",
    );
  }

  const cleanPhoneNumber =
    phoneNumber.replace(
      /\D/g,
      "",
    );

  if (!cleanPhoneNumber) {
    throw new Error(
      "Le numéro WhatsApp est invalide.",
    );
  }

  const cleanFirstName =
    firstName?.trim() ||
    "Client";

  const cleanMatricule =
    matricule.trim();

  if (!cleanMatricule) {
    throw new Error(
      "Le matricule du dossier est absent.",
    );
  }

  const language =
    normalizeLanguage(
      preferredLanguage,
    );

  const templateName =
    getTemplateName(
      language,
    );

  const response =
    await fetch(
      `https://graph.facebook.com/v23.0/${phoneNumberId}/messages`,
      {
        method: "POST", signal: AbortSignal.timeout(15000),

        headers: {
          Authorization:
            `Bearer ${accessToken}`,

          "Content-Type":
            "application/json",
        },

        body:
          JSON.stringify({
            ...(eventId ? {biz_opaque_callback_data:eventId} : {}),
            messaging_product:
              "whatsapp",

            recipient_type:
              "individual",

            to:
              cleanPhoneNumber,

            type:
              "template",

            template: {
              name:
                templateName,

              language: {
                code:
                  language,
              },

              components: [
                {
                  type:
                    "body",

                  parameters: [
                    {
                      type:
                        "text",

                      text:
                        cleanFirstName,
                    },

                    {
                      type:
                        "text",

                      text:
                        cleanMatricule,
                    },
                  ],
                },
              ],
            },
          }),
      },
    );

  let result: {
    messages?: Array<{
      id?: string;
    }>;

    error?: {
      message?: string;
      type?: string;
      code?: number;
      error_subcode?: number;
      fbtrace_id?: string;
    };

    [key: string]:
      unknown;
  };

  try {
    result =
      (await response.json()) as typeof result;
  } catch {
    throw new Error(
      `Meta a retourné une réponse invalide (${response.status}).`,
    );
  }

  if (!response.ok) {
    console.error(
      "Erreur WhatsApp :",
      {status:
          response.status,language,template:
          templateName,errorCode: result.error?.code},
    );

    throw new ProviderError("Meta",result.error?.code??response.status);
  }

  const messageId =
    result?.messages?.[0]?.id ??
    null;

  if (!messageId) throw new Error("Réponse Meta sans identifiant de message.");

  console.log(
    "Notification WhatsApp acceptée par Meta :",
    {language,template:
        templateName,messageId},
  );

  return result;
}

const PARTNER_TEMPLATE_NAME =
  "partner_insurance_available_fr";

export async function sendPartnerWhatsAppMessage({
  phoneNumber,
  eventId,
  partnerName,
  clientName,
  matricule,
}: SendPartnerWhatsAppMessageParams) {
  const accessToken =
    process.env.WHATSAPP_ACCESS_TOKEN;

  const phoneNumberId =
    process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!accessToken) {
    throw new Error(
      "WHATSAPP_ACCESS_TOKEN est absent dans .env.local",
    );
  }

  if (!phoneNumberId) {
    throw new Error(
      "WHATSAPP_PHONE_NUMBER_ID est absent dans .env.local",
    );
  }

  const cleanPhoneNumber =
    phoneNumber.replace(
      /\D/g,
      "",
    );

  if (!cleanPhoneNumber) {
    throw new Error(
      "Le numéro WhatsApp du partenaire est invalide.",
    );
  }

  const cleanPartnerName =
    partnerName.trim() ||
    "Partenaire";

  const cleanClientName =
    clientName.trim() ||
    "Client";

  const cleanMatricule =
    matricule.trim();

  if (!cleanMatricule) {
    throw new Error(
      "Le matricule du dossier est absent.",
    );
  }

  const response =
    await fetch(
      `https://graph.facebook.com/v23.0/${phoneNumberId}/messages`,
      {
        method: "POST", signal: AbortSignal.timeout(15000),

        headers: {
          Authorization:
            `Bearer ${accessToken}`,

          "Content-Type":
            "application/json",
        },

        body:
          JSON.stringify({
            ...(eventId ? {biz_opaque_callback_data:eventId} : {}),
            messaging_product:
              "whatsapp",

            recipient_type:
              "individual",

            to:
              cleanPhoneNumber,

            type:
              "template",

            template: {
              name:
                PARTNER_TEMPLATE_NAME,

              language: {
                code:
                  "fr",
              },

              components: [
                {
                  type:
                    "body",

                  parameters: [
                    {
                      type:
                        "text",

                      text:
                        cleanPartnerName,
                    },

                    {
                      type:
                        "text",

                      text:
                        cleanClientName,
                    },

                    {
                      type:
                        "text",

                      text:
                        cleanMatricule,
                    },
                  ],
                },
              ],
            },
          }),
      },
    );

  let result: {
    messages?: Array<{
      id?: string;
    }>;

    error?: {
      message?: string;
      type?: string;
      code?: number;
      error_subcode?: number;
      fbtrace_id?: string;
    };

    [key: string]:
      unknown;
  };

  try {
    result =
      (await response.json()) as typeof result;
  } catch {
    throw new Error(
      `Meta a retourné une réponse invalide (${response.status}).`,
    );
  }

  if (!response.ok) {
    console.error(
      "Erreur WhatsApp partenaire :",
      {status:
          response.status,template:
          PARTNER_TEMPLATE_NAME,errorCode: result.error?.code},
    );

    throw new ProviderError("Meta",result.error?.code??response.status);
  }

  const messageId =
    result?.messages?.[0]?.id ??
    null;

  if (!messageId) throw new Error("Réponse Meta sans identifiant de message.");

  console.log(
    "Notification WhatsApp partenaire acceptée par Meta :",
    {template:
        PARTNER_TEMPLATE_NAME,messageId},
  );

  return result;
}
