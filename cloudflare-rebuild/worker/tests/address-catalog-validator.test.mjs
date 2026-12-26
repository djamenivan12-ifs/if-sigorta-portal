import test from "node:test";
import assert from "node:assert/strict";
import { validateAddressCatalog } from "../scripts/validate-address-catalog.mjs";

function fixture() {
  return {
    provinces: [{ id: 6, name: "Ankara" }],
    districts: [{ id: 12, province_id: 6, name: "Çankaya" }],
    neighborhoods: [{ id: 33, district_id: 12, name: "Kızılay" }],
  };
}

test("address catalog validator accepts consistent parent-child references", () => {
  const result = validateAddressCatalog(fixture(), { enforceExpectedCounts: false });
  assert.equal(result.ok, true);
  assert.deepEqual(result.counts, { provinces: 1, districts: 1, neighborhoods: 1 });
});

test("address catalog validator rejects broken foreign-key references", () => {
  const data = fixture();
  data.districts[0].province_id = 999;
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("references missing province_id=999")));
});

test("address catalog validator rejects duplicate IDs and blank names", () => {
  const data = fixture();
  data.provinces.push({ id: 6, name: " " });
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("duplicate id 6")));
  assert.ok(result.errors.some((error) => error.includes("empty name")));
});

test("address catalog validator enforces known source row counts by default", () => {
  const result = validateAddressCatalog(fixture());
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("expected 81")));
  assert.ok(result.errors.some((error) => error.includes("expected 32068")));
});
