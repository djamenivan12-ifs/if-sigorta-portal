import test from "node:test";
import assert from "node:assert/strict";
import { adaptStagingDossierForSkyline, isStagingDossierClientConfigValid, prepareNextStagingDossierOnSkyline } from "./staging-dossier-preview.mjs";

const dossier = {
  passport: "SYNTHETIC123", kimlik: "", hasKimlik: false, kimlikExpirationDate: "",
  startDate: "2027-01-01", durationYears: 2, birthDate: "2000-01-01",
  firstName: "Synthetic", lastName: "Example", gender: "Erkek",
  originalNationality: "Niger", nationalityCode: "NER", province: "Test Province",
  district: "Test District", address: "Test Quarter, Test Street, No: 1",
};
const config = {
  baseUrl: "https://if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app",
  allowedHost: "if-sigorta-portal-git-feature-if-auto-djamenivan12-ifs.vercel.app",
  secret: "a".repeat(64), vercelBypass: "b".repeat(40),
};
const formPage = { url: () => "https://skylinegroupsigorta.com/app/ysSatinAlma" };
const intake = { status: "staging_dossier_ready", dossier, reservationRetained: true, providerMappingVerified: false, providerContacted: false, canPurchase: false, canUpload: false, automaticFinalizationAllowed: false, retryAllowed: false };

test("staging credentials are pinned to the exact protected preview host", () => {
  assert.equal(isStagingDossierClientConfigValid(config), true);
  assert.equal(isStagingDossierClientConfigValid({ ...config, baseUrl: "https://ifsigorta.com" }), false);
  assert.equal(isStagingDossierClientConfigValid({ ...config, allowedHost: "attacker.example" }), false);
});

test("staging dossier maps only to one observed provider option for the same ISO code", () => {
  const mapped = adaptStagingDossierForSkyline(dossier, [{ label: "Nijer", value: "", disabled: false }]);
  assert.equal(mapped.status, "case_nationality_candidate");
  assert.equal(mapped.client.nationality, "Nijer");
  assert.equal(mapped.providerIso3, "NER");
  assert.equal(mapped.providerMappingVerified, false);
  assert.equal(mapped.operatorConfirmationRequired, true);
  assert.equal(adaptStagingDossierForSkyline(dossier, [{ label: "Nijerya", disabled: false }]).reason, "provider_nationality_not_visible");
  assert.equal(adaptStagingDossierForSkyline(dossier, [{ label: "Nijer" }, { label: "Nigerien" }]).reason, "provider_nationality_ambiguous");
});

test("invalid source nationality never produces a Skyline client", () => {
  const invalid = { ...dossier, nationalityCode: "NGA" };
  assert.equal(adaptStagingDossierForSkyline(invalid, [{ label: "Nijer" }]).reason, "source_nationality_unmapped");
});

test("a non-Skyline page is rejected before any IF Sigorta claim", async () => {
  let claims = 0;
  const result = await prepareNextStagingDossierOnSkyline({ url: () => "https://skylinegroupsigorta.com/login" }, config, {
    ask: async () => "OUI", fetchNext: async () => { claims += 1; return intake; },
  });
  assert.equal(result.report.reason, "skyline_form_not_open");
  assert.equal(claims, 0);
});

test("empty paid queue stays idle without reading provider options", async () => {
  let optionReads = 0;
  const result = await prepareNextStagingDossierOnSkyline(formPage, config, {
    ask: async () => "OUI", fetchNext: async () => ({ status: "idle", reason: "queue_empty" }),
    inspectOptions: async () => { optionReads += 1; throw Error("must not inspect"); },
  });
  assert.equal(result.report.status, "idle");
  assert.equal(optionReads, 0);
});

test("uncertain nationality leaves the reservation held and never writes Skyline fields", async () => {
  let preparations = 0;
  const result = await prepareNextStagingDossierOnSkyline(formPage, config, {
    ask: async () => "OUI", fetchNext: async () => intake,
    inspectOptions: async () => ({ status: "observed_read_only", options: [{ label: "Nijerya" }] }),
    prepare: async () => { preparations += 1; },
  });
  assert.equal(result.report.reason, "provider_nationality_not_visible");
  assert.equal(result.report.reservationRetained, true);
  assert.equal(result.report.retryAllowed, false);
  assert.equal(preparations, 0);
});

test("case-specific option confirmation gates in-memory preparation and still cannot purchase", async () => {
  let prompts = 0, preparations = 0;
  const result = await prepareNextStagingDossierOnSkyline(formPage, config, {
    ask: async () => { prompts += 1; return "OUI"; }, fetchNext: async () => intake,
    inspectOptions: async () => ({ status: "observed_read_only", options: [{ label: "Nijer", value: "", disabled: false }] }),
    prepare: async (_page, client) => {
      preparations += 1;
      assert.equal(client.nationality, "Nijer");
      return { startDateVerified: true, endDateVerified: true, quotePerformed: false, purchasePerformed: false };
    },
  });
  assert.equal(prompts, 1);
  assert.equal(preparations, 1);
  assert.equal(result.report.status, "prepared_for_operator_review");
  assert.equal(result.report.reservationRetained, true);
  assert.equal(result.report.providerMappingVerified, false);
  assert.equal(result.report.purchasePerformed, false);
  assert.equal(result.report.canPurchase, false);
  assert.equal(result.report.canUpload, false);
  assert.equal(JSON.stringify(result.report).includes("SYNTHETIC123"), false);
});

test("operator refusal and uncertain preparation do not retry or issue", async () => {
  let preparations = 0;
  const options = async () => ({ status: "observed_read_only", options: [{ label: "Nijer" }] });
  const refused = await prepareNextStagingDossierOnSkyline(formPage, config, {
    ask: async () => "STOP", fetchNext: async () => intake, inspectOptions: options,
    prepare: async () => { preparations += 1; },
  });
  assert.equal(refused.report.reason, "nationality_mapping_not_confirmed");
  const uncertain = await prepareNextStagingDossierOnSkyline(formPage, config, {
    ask: async () => "OUI", fetchNext: async () => intake, inspectOptions: options,
    prepare: async () => { preparations += 1; throw Error("sensitive provider error"); },
  });
  assert.equal(uncertain.report.reason, "skyline_preparation_interrupted");
  assert.equal(uncertain.report.retryAllowed, false);
  assert.equal(preparations, 1);
});
