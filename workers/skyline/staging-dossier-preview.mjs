import { fetchNextReservedStagingDossier } from "./staging-dossier-client.mjs";
import { isLocalDossierPayload } from "./dossier-payload.mjs";
import { resolveNationalityCode } from "./nationality-mapping.mjs";
import { supervisedPrepare } from "./supervised-prepare.mjs";
import { isFormUrl } from "./inspection-target.mjs";
import { inspectSkylineNationalityOptions } from "./skyline-nationality-options.mjs";

export const STAGING_PREVIEW_HOST = "if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app";

const operationFlags = {
  purchasePerformed: false,
  canPurchase: false,
  canUpload: false,
  automaticFinalizationAllowed: false,
};

function blocked(reason, extra = {}) {
  return {
    report: {
      status: "blocked",
      reason,
      ...extra,
      ...operationFlags,
      providerMappingVerified: false,
      retryAllowed: false,
    },
  };
}

export function isStagingDossierClientConfigValid(config) {
  try {
    const url = new URL(config?.baseUrl);
    return url.protocol === "https:" && url.hostname === STAGING_PREVIEW_HOST && url.port === "" &&
      url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash &&
      config?.allowedHost === STAGING_PREVIEW_HOST &&
      typeof config?.secret === "string" && /^[a-f0-9]{64}$/u.test(config.secret) &&
      typeof config?.vercelBypass === "string" && config.vercelBypass.length >= 20 &&
      config.vercelBypass.length <= 256 && config.vercelBypass !== config.secret;
  } catch {
    return false;
  }
}

// The IF Sigorta ISO code is internal. Use an exact option observed in the
// open Skyline dropdown and require a separate operator confirmation per case.
export function adaptStagingDossierForSkyline(dossier, observedOptions) {
  if (!isLocalDossierPayload(dossier)) return { status: "blocked", reason: "dossier_shape_invalid" };
  const original = resolveNationalityCode(dossier.originalNationality);
  if (original.status !== "resolved" || dossier.nationalityCode !== original.iso3) {
    return { status: "blocked", reason: "source_nationality_unmapped" };
  }
  if (!Array.isArray(observedOptions)) return { status: "blocked", reason: "provider_options_unavailable" };
  const matches = [...new Set(observedOptions
    .filter(option => option && typeof option.label === "string" && option.disabled !== true)
    .filter(option => resolveNationalityCode(option.label).iso3 === original.iso3)
    .map(option => option.label.trim()))];
  if (matches.length !== 1) {
    return { status: "blocked", reason: matches.length ? "provider_nationality_ambiguous" : "provider_nationality_not_visible" };
  }
  const client = {
    passport: dossier.passport,
    kimlik: dossier.kimlik,
    hasKimlik: dossier.hasKimlik,
    kimlikExpirationDate: dossier.kimlikExpirationDate,
    startDate: dossier.startDate,
    durationYears: dossier.durationYears,
    birthDate: dossier.birthDate,
    firstName: dossier.firstName,
    lastName: dossier.lastName,
    gender: dossier.gender,
    nationality: matches[0],
    province: dossier.province,
    district: dossier.district,
    address: dossier.address,
  };
  return {
    status: "case_nationality_candidate",
    client,
    providerNationality: matches[0],
    providerIso3: original.iso3,
    providerMappingVerified: false,
    operatorConfirmationRequired: true,
  };
}

/**
 * One operator-triggered staging intake. The paid dossier is claimed once,
 * read through the short-lived grant, adapted in memory and passed to the
 * existing supervised Skyline preparation. It never quotes or purchases.
 */
export async function prepareNextStagingDossierOnSkyline(page, config, {
  ask,
  progress = () => {},
  widgetReport = () => {},
  fetchNext = fetchNextReservedStagingDossier,
  inspectOptions = inspectSkylineNationalityOptions,
  prepare = supervisedPrepare,
} = {}) {
  if (!isFormUrl(page?.url?.())) return blocked("skyline_form_not_open");
  if (!isStagingDossierClientConfigValid(config)) return blocked("invalid_staging_configuration");
  if (typeof ask !== "function") return blocked("operator_prompt_unavailable");

  let intake;
  try {
    intake = await fetchNext(config);
  } catch {
    return blocked("staging_claim_uncertain", { reservationMayBeHeld: true, manualReviewRequired: true });
  }
  if (intake?.status === "idle") {
    return { report: { status: "idle", reason: intake.reason, ...operationFlags, retryAllowed: false } };
  }
  if (intake?.status !== "staging_dossier_ready" || intake.canPurchase !== false || intake.canUpload !== false ||
      intake.providerContacted !== false || intake.providerMappingVerified !== false ||
      intake.automaticFinalizationAllowed !== false || intake.retryAllowed !== false ||
      intake.reservationRetained !== true || !isLocalDossierPayload(intake.dossier)) {
    return blocked(intake?.reason || "staging_dossier_unverified", {
      reservationRetained: intake?.reservationRetained === true,
      reservationMayBeHeld: intake?.reservationMayBeHeld === true,
      manualReviewRequired: intake?.reservationRetained === true || intake?.reservationMayBeHeld === true,
    });
  }
  const reservationRetained = intake.reservationRetained === true;

  let observed;
  try {
    observed = await inspectOptions(page);
  } catch {
    return blocked("provider_options_unavailable", { reservationRetained, manualReviewRequired: reservationRetained });
  }
  if (observed?.status !== "observed_read_only" || !Array.isArray(observed.options)) {
    return blocked("provider_options_unavailable", { reservationRetained, manualReviewRequired: reservationRetained });
  }
  const mapped = adaptStagingDossierForSkyline(intake.dossier, observed.options);
  if (mapped.status !== "case_nationality_candidate") {
    return blocked(mapped.reason, { reservationRetained, manualReviewRequired: reservationRetained });
  }

  let confirmation;
  try {
    confirmation = await ask(`Vérifiez que l’option Skyline « ${mapped.providerNationality} » correspond à la nationalité du dossier IF Sigorta. Tapez OUI pour continuer, sinon STOP. `);
  } catch {
    return blocked("nationality_confirmation_unavailable", { reservationRetained, manualReviewRequired: reservationRetained });
  }
  if (confirmation !== "OUI") {
    return blocked("nationality_mapping_not_confirmed", { reservationRetained, manualReviewRequired: reservationRetained });
  }

  let preparation;
  try {
    preparation = await prepare(page, mapped.client, ask, progress, widgetReport);
  } catch {
    return blocked("skyline_preparation_interrupted", { reservationRetained, manualReviewRequired: reservationRetained });
  }
  if (preparation?.quotePerformed !== false || preparation?.purchasePerformed !== false ||
      preparation?.startDateVerified !== true || preparation?.endDateVerified !== true) {
    return blocked("skyline_preparation_unverified", { reservationRetained, manualReviewRequired: reservationRetained });
  }

  return {
    client: mapped.client,
    preparation,
    report: {
      status: "prepared_for_operator_review",
      reservationRetained,
      caseNationalityConfirmed: true,
      providerMappingVerified: false,
      ...operationFlags,
      automaticRetryAllowed: false,
    },
  };
}
