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

test("address catalog validator rejects duplicate external IDs within a table", () => {
  const data = {
    provinces: [{ id: 6, external_id: 6, name: "Ankara" }],
    districts: [
      { id: 12, external_id: 7, province_id: 6, name: "Çankaya" },
      { id: 13, external_id: 7, province_id: 6, name: "Yenimahalle" },
    ],
    neighborhoods: [{ id: 33, external_id: 33, district_id: 12, name: "Kızılay" }],
  };
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("districts has duplicate external_id 7")));
});

test("address catalog validator rejects duplicate province names", () => {
  const data = {
    provinces: [{ id: 6, external_id: 6, name: "Ankara" }, { id: 7, external_id: 7, name: "Ankara" }],
    districts: [{ id: 12, province_id: 6, name: "Çankaya" }],
    neighborhoods: [{ id: 33, district_id: 12, name: "Kızılay" }],
  };
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('provinces has duplicate name "Ankara"')));
});

test("address catalog validator allows null external IDs and rejects malformed non-null values", () => {
  const data = {
    provinces: [{ id: 6, external_id: null, name: "Ankara" }],
    districts: [{ id: 12, external_id: "not-an-integer", province_id: 6, name: "Çankaya" }],
    neighborhoods: [{ id: 33, external_id: 33, district_id: 12, name: "Kızılay" }],
  };
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("districts[0] has an invalid external_id")));
});

test("address catalog validator rejects string and boolean identifiers instead of coercing them", () => {
  const data = {
    provinces: [{ id: "6", external_id: true, name: "Ankara" }],
    districts: [{ id: 12, province_id: "6", name: "Çankaya" }],
    neighborhoods: [{ id: 33, district_id: 12, name: "Kızılay" }],
  };
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("provinces[0] has an invalid id")));
  assert.ok(result.errors.some((error) => error.includes("provinces[0] has an invalid external_id")));
  assert.ok(result.errors.some((error) => error.includes("districts[0] references missing province_id=6")));
});

test("address catalog validator reports malformed parent rows without throwing", () => {
  const data = {
    provinces: [null, { id: 6, name: "Ankara" }],
    districts: [{ id: 12, province_id: 6, name: "Çankaya" }],
    neighborhoods: [{ id: 33, district_id: 12, name: "Kızılay" }],
  };
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("provinces[0] must be an object")));
});

test("address catalog validator rejects non-object child rows without throwing", () => {
  const data = {
    provinces: [{ id: 6, name: "Ankara" }],
    districts: [null, { id: 12, province_id: 6, name: "Çankaya" }],
    neighborhoods: [{ id: 33, district_id: 12, name: "Kızılay" }],
  };
  const result = validateAddressCatalog(data, { enforceExpectedCounts: false });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("districts[0] must be an object")));
});
