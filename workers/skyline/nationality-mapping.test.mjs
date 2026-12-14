import test from "node:test";
import assert from "node:assert/strict";
import { resolveNationalityCode, resolveSkylineNationality } from "./nationality-mapping.mjs";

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
