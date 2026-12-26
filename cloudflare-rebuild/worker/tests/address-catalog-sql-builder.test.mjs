import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { buildAddressCatalogSql } from "../scripts/build-address-catalog-sql.mjs";

const schema = [
  readFileSync(join(import.meta.dirname, "../migrations/0001_control_plane.sql"), "utf8"),
  readFileSync(join(import.meta.dirname, "../migrations/0002_address_catalog.sql"), "utf8"),
];

function fixture() {
  return {
    provinces: [
      { id: 6, external_id: 6, name: "Ankara" },
      { id: 34, external_id: null, name: "İstanbul" },
    ],
    districts: [
      { id: 12, external_id: 12, province_id: 6, name: "Çankaya" },
      { id: 13, external_id: 13, province_id: 6, name: "O'Neil" },
      { id: 14, external_id: null, province_id: 34, name: "Kadıköy" },
    ],
    neighborhoods: [
      { id: 33, external_id: 33, district_id: 12, name: "Kızılay" },
    ],
  };
}

test("address SQL builder emits deterministic, correctly escaped insert-only SQL", () => {
  const data = fixture();
  const first = buildAddressCatalogSql(data, { enforceExpectedCounts: false });
  const second = buildAddressCatalogSql(data, { enforceExpectedCounts: false });
  assert.equal(first.sql, second.sql);
  assert.deepEqual(first.counts, { provinces: 2, districts: 3, neighborhoods: 1 });
  assert.match(first.sql, /'O''Neil'/);
  assert.match(first.sql, /VALUES \(34, NULL, 'İstanbul'\)/);
  assert.match(first.sql, /BEGIN;/);
  assert.match(first.sql, /COMMIT;/);
  assert.doesNotMatch(first.sql, /INSERT OR REPLACE|INSERT OR IGNORE|DELETE FROM/);
});

test("generated address SQL applies to the real migration schema with foreign keys intact", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const migration of schema) db.exec(migration);
    const { sql } = buildAddressCatalogSql(fixture(), { enforceExpectedCounts: false });
    db.exec(sql);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM provinces").get().n, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM districts").get().n, 3);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM neighborhoods").get().n, 1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    assert.equal(db.prepare("SELECT name FROM districts WHERE id = 13").get().name, "O'Neil");
  } finally {
    db.close();
  }
});

test("address SQL builder refuses invalid hierarchy before producing SQL", () => {
  const data = fixture();
  data.neighborhoods[0].district_id = 999;
  assert.throws(
    () => buildAddressCatalogSql(data, { enforceExpectedCounts: false }),
    (error) => error.message === "Address catalog validation failed" &&
      error.validation.errors.some((message) => message.includes("references missing district_id=999")),
  );
});

test("address SQL builder rejects malformed identifiers and blank names", () => {
  const data = fixture();
  data.provinces[0].id = "6";
  data.districts[0].name = "  ";
  assert.throws(
    () => buildAddressCatalogSql(data, { enforceExpectedCounts: false }),
    (error) => error.validation.errors.some((message) => message.includes("invalid id")) &&
      error.validation.errors.some((message) => message.includes("empty name")),
  );
});
