import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveNationalityCode, resolveSkylineNationality } from "./nationality-mapping.mjs";


test("every nationality offered by the direct form maps to a reviewed ISO-3 code", () => {
  const source = readFileSync(new URL("../../app/demande/etape-1/page.tsx", import.meta.url), "utf8");
  const options = [...source.matchAll(/\{\s*value:\s*"([^"]+)"/g)].map((match) => match[1]);
  assert.equal(options.length, 146, "review the mapping when the direct-form country list changes");
  for (const value of options) {
    const result = resolveNationalityCode(value);
    assert.equal(result.status, "resolved", `unmapped direct-form nationality: ${value}`);
    assert.match(result.iso3, /^[A-Z]{3}$/);
  }
  assert.equal(resolveNationalityCode("CM").iso3, "CMR");
});


test("every nationality offered by the partner form maps to a reviewed ISO-3 code", () => {
  const source = readFileSync(new URL("../../app/partenaire/(protected)/nouvelle-demande/PartnerClientStep.tsx", import.meta.url), "utf8");
  const block = source.match(/const nationalities = \[([\s\S]*?)\];/);
  assert.ok(block, "partner nationality options should be found");
  const options = [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.equal(options.length, 52, "review the mapping when the partner-form list changes");
  for (const value of options) {
    const result = resolveNationalityCode(value);
    assert.equal(result.status, "resolved", `unmapped partner nationality: ${value}`);
    assert.match(result.iso3, /^[A-Z]{3}$/);
  }
});

test("French, English and Turkish Niger labels resolve to the same ISO code", () => {
  for (const value of ["Niger", "Nigérienne", "Nigerien", "Nijer"]) {
    assert.deepEqual(resolveNationalityCode(value), { status: "resolved", iso3: "NER" });
  }
  for (const value of ["Nigeria", "Nigériane", "Nigerian", "Nijerya"]) {
    assert.deepEqual(resolveNationalityCode(value), { status: "resolved", iso3: "NGA" });
  }
});
test("Congo Brazzaville and DRC remain distinct", () => {
  assert.equal(resolveNationalityCode("Congolaise (Congo-Brazzaville)").iso3, "COG");
  assert.equal(resolveNationalityCode("Congolaise (RDC)").iso3, "COD");
  assert.equal(resolveNationalityCode("Congo").iso3, "COG");
});
test("provider option is never guessed from the internal country code", () => {
  assert.deepEqual(resolveSkylineNationality("Niger"), { status: "provider_mapping_unverified", iso3: "NER", providerValue: null });
  assert.deepEqual(resolveSkylineNationality("Niger", { NER: "Nijer" }), { status: "mapped", iso3: "NER", providerValue: "Nijer" });
});
test("unknown, empty and unsafe input are blocked", () => {
  assert.deepEqual(resolveNationalityCode("Atlantis"), { status: "unmapped" });
  assert.deepEqual(resolveNationalityCode(""), { status: "unmapped" });
  assert.equal(resolveSkylineNationality("Niger", { NER: " Nijer" }).status, "provider_mapping_unverified");
});
test("apostrophe and diacritic variants resolve", () => {
  assert.equal(resolveNationalityCode("Côte d’Ivoire").iso3, "CIV");
  assert.equal(resolveNationalityCode("Cote d'Ivoire").iso3, "CIV");
});
