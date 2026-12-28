import type { Env } from "./index.ts";

export const siteOrigin = "https://ifsigorta.com";
const active = new WeakSet<object>();

// The preview entry point must never acquire production access by changing
// APP_ENV or copying a feature flag. Only the gated release handler calls this.
export function canServe(env: {APP_ENV: string}): boolean {
  return env.APP_ENV === "preview" || (env.APP_ENV === "production" && active.has(env));
}

export interface ReleaseBindings {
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
  const env: Env = {
    APP_ENV: "production", DB: bindings.RELEASE_DB, DOCUMENTS: bindings.RELEASE_DOCUMENTS,
    AUTH_ORIGIN: siteOrigin, ALLOWED_ORIGINS: siteOrigin, AUTH_RATE_LIMIT_KEY: bindings.AUTH_RATE_LIMIT_KEY,
    ENABLE_PREVIEW_AUTH: "true", ENABLE_PREVIEW_PUBLIC_QUOTE: "true",
    ENABLE_PREVIEW_TRACKING: "true", ENABLE_PREVIEW_REQUESTS: "true",
    ENABLE_PREVIEW_PAYMENTS: "true", ENABLE_PREVIEW_DOWNLOADS: "true",
    ENABLE_PREVIEW_STAFF: "true", ENABLE_PREVIEW_ACCOUNTING: "true",
    ENABLE_PREVIEW_ADMIN_READS: "false", ENABLE_PREVIEW_REMINDERS: "false", ENABLE_PREVIEW_DELIVERY: "false",
  };
  active.add(env);
  return env;
}
