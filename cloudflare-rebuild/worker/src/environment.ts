import type { Env } from "./index.ts";

export const siteOrigin = "https://ifsigorta.com";
const active = new WeakSet<object>();

// The preview entry point must never acquire production access by changing
// APP_ENV or copying a feature flag. Only the gated release handler calls this.
export function canServe(env: {APP_ENV: string}): boolean {
  return env.APP_ENV === "preview" || (env.APP_ENV === "production" && active.has(env));
}

export interface DeliveryBindings {
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  ADMIN_NOTIFICATION_EMAIL?: string;
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_WEBHOOK_VERIFY_TOKEN?: string;
  MAIL_ENABLED_FROM?: string;
  WHATSAPP_ENABLED_FROM?: string;
}

export function productionChannels(config: DeliveryBindings) {
  const instant = (value?: string) => value && /^\d{10}$/.test(value) && Number(value)>0
    && Number(value)<=Math.floor(Date.now()/1000) ? Number(value) : null;
  const email = /^re_[a-zA-Z0-9_.-]{15,200}$/.test(config.RESEND_API_KEY??"") &&
    /^[a-z0-9+_.-]+@(?:[a-z0-9-]+\.)*ifsigorta\.com$/i.test(config.RESEND_FROM_EMAIL??"") &&
    /^[a-z0-9+_.-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(config.ADMIN_NOTIFICATION_EMAIL??"")
      ? instant(config.MAIL_ENABLED_FROM) : null;
  const whatsapp = /^[a-zA-Z0-9_.-]{40,4096}$/.test(config.WHATSAPP_ACCESS_TOKEN??"") &&
    /^\d{8,24}$/.test(config.WHATSAPP_PHONE_NUMBER_ID??"") ? instant(config.WHATSAPP_ENABLED_FROM) : null;
  return {email,whatsapp};
}

export interface ReleaseBindings extends DeliveryBindings {
  RELEASE_DB: NonNullable<Env["DB"]>;
  RELEASE_DOCUMENTS: NonNullable<Env["DOCUMENTS"]>;
  AUTH_RATE_LIMIT_KEY: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

export async function openSite(bindings: ReleaseBindings): Promise<Env | null> {
  if (!/^[0-9a-f]{64}$/.test(bindings.AUTH_RATE_LIMIT_KEY) ||
      !bindings.RELEASE_DB || !bindings.RELEASE_DOCUMENTS) return null;
  try {
    const state = await bindings.RELEASE_DB.prepare(
      "SELECT enabled FROM site_release WHERE origin=? AND enabled=1"
    ).bind(siteOrigin).first<{enabled: number}>();
    if (state?.enabled !== 1) return null;
  } catch { return null; }
  const channels = productionChannels(bindings);
  const env: Env = {
    ...(channels.email ? {
      RESEND_API_KEY:bindings.RESEND_API_KEY, RESEND_FROM_EMAIL:bindings.RESEND_FROM_EMAIL,
      ADMIN_NOTIFICATION_EMAIL:bindings.ADMIN_NOTIFICATION_EMAIL, MAIL_ENABLED_FROM:bindings.MAIL_ENABLED_FROM
    } : {}),
    ...(channels.whatsapp ? {
      WHATSAPP_ACCESS_TOKEN:bindings.WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID:bindings.WHATSAPP_PHONE_NUMBER_ID,
      WHATSAPP_ENABLED_FROM:bindings.WHATSAPP_ENABLED_FROM, WHATSAPP_APP_SECRET:bindings.WHATSAPP_APP_SECRET,
      WHATSAPP_WEBHOOK_VERIFY_TOKEN:bindings.WHATSAPP_WEBHOOK_VERIFY_TOKEN
    } : {}),
    APP_ENV: "production", DB: bindings.RELEASE_DB, DOCUMENTS: bindings.RELEASE_DOCUMENTS,
    AUTH_ORIGIN: siteOrigin, ALLOWED_ORIGINS: siteOrigin, AUTH_RATE_LIMIT_KEY: bindings.AUTH_RATE_LIMIT_KEY,
    ENABLE_PREVIEW_AUTH: "true", ENABLE_PREVIEW_PUBLIC_QUOTE: "true",
    ENABLE_PREVIEW_TRACKING: "true", ENABLE_PREVIEW_REQUESTS: "true",
    ENABLE_PREVIEW_PAYMENTS: "true", ENABLE_PREVIEW_DOWNLOADS: "true",
    ENABLE_PREVIEW_STAFF: "true", ENABLE_PREVIEW_ACCOUNTING: "true",
    ENABLE_PREVIEW_ADMIN_READS: "false", ENABLE_PREVIEW_REMINDERS: "false", ENABLE_PREVIEW_DELIVERY: channels.email || channels.whatsapp ? "true" : "false",
  };
  active.add(env);
  return env;
}
