import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const controlPlaneMigration = readFileSync(join(import.meta.dirname, "../migrations/0001_control_plane.sql"), "utf8");
const migration = readFileSync(join(import.meta.dirname, "../migrations/0002_address_catalog.sql"), "utf8");

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(controlPlaneMigration);
  db.exec(migration);
  return db;
}

function seedHierarchy(db) {
  db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (?, ?, ?)").run(6, 6, "Ankara");
  db.prepare("INSERT INTO districts(id, external_id, province_id, name) VALUES (?, ?, ?, ?)").run(101, 101, 6, "Çankaya");
  db.prepare("INSERT INTO neighborhoods(id, external_id, district_id, name) VALUES (?, ?, ?, ?)").run(1001, 1001, 101, "Kızılay");
}

test("address catalog migration creates the three related tables", () => {
  const db = setup();
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('provinces', 'districts', 'neighborhoods') ORDER BY name").all();
  assert.deepEqual(rows.map((row) => row.name), ["districts", "neighborhoods", "provinces"]);
  db.close();
});


test("address catalog migration is recorded in the shared migration ledger", () => {
  const db = setup();
  const ids = db.prepare("SELECT id FROM schema_migrations ORDER BY id").all().map((row) => row.id);
  assert.deepEqual(ids, ["0001_control_plane", "0002_address_catalog"]);
  db.close();
});

test("a valid province-district-neighborhood hierarchy is accepted", () => {
  const db = setup();
  seedHierarchy(db);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM provinces").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM districts").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM neighborhoods").get().n, 1);
  db.close();
});

test("province external IDs and names preserve production uniqueness", () => {
  const db = setup();
  db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (1, 1, 'Ankara')").run();
  assert.throws(() => db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (2, 2, 'Ankara')").run(), /UNIQUE constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (3, 1, 'Izmir')").run(), /UNIQUE constraint failed/);
  db.close();
});

test("district and neighborhood external IDs are unique", () => {
  const db = setup();
  seedHierarchy(db);
  db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (34, 34, 'İstanbul')").run();
  assert.throws(() => db.prepare("INSERT INTO districts(id, external_id, province_id, name) VALUES (102, 101, 34, 'Çankaya')").run(), /UNIQUE constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO neighborhoods(id, external_id, district_id, name) VALUES (1002, 1001, 101, 'Bahçelievler')").run(), /UNIQUE constraint failed/);
  db.close();
});

test("same district names can exist in different provinces", () => {
  const db = setup();
  db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (6, 6, 'Ankara'), (34, 34, 'İstanbul')").run();
  db.prepare("INSERT INTO districts(id, external_id, province_id, name) VALUES (101, 101, 6, 'Merkez'), (201, 201, 34, 'Merkez')").run();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM districts WHERE name = 'Merkez'").get().n, 2);
  db.close();
});

test("foreign keys reject districts and neighborhoods without parents", () => {
  const db = setup();
  assert.throws(() => db.prepare("INSERT INTO districts(id, external_id, province_id, name) VALUES (1, 1, 999, 'Orphan district')").run(), /FOREIGN KEY constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO neighborhoods(id, external_id, district_id, name) VALUES (1, 1, 999, 'Orphan neighborhood')").run(), /FOREIGN KEY constraint failed/);
  db.close();
});

test("blank province, district, and neighborhood names are rejected", () => {
  const db = setup();
  assert.throws(() => db.prepare("INSERT INTO provinces(id, name) VALUES (1, '   ')").run(), /CHECK constraint failed/);
  db.prepare("INSERT INTO provinces(id, name) VALUES (6, 'Ankara')").run();
  assert.throws(() => db.prepare("INSERT INTO districts(id, province_id, name) VALUES (1, 6, '  ')").run(), /CHECK constraint failed/);
  db.prepare("INSERT INTO districts(id, province_id, name) VALUES (101, 6, 'Çankaya')").run();
  assert.throws(() => db.prepare("INSERT INTO neighborhoods(id, district_id, name) VALUES (1, 101, '')").run(), /CHECK constraint failed/);
  db.close();
});


test("address catalog foreign keys cascade parent ID updates and restrict parent deletion", () => {
  const db = setup();
  seedHierarchy(db);

  db.prepare("UPDATE provinces SET id = 7 WHERE id = 6").run();
  assert.equal(db.prepare("SELECT province_id FROM districts WHERE id = 101").get().province_id, 7);

  assert.throws(
    () => db.prepare("DELETE FROM provinces WHERE id = 7").run(),
    /FOREIGN KEY constraint failed/,
  );
  assert.throws(
    () => db.prepare("DELETE FROM districts WHERE id = 101").run(),
    /FOREIGN KEY constraint failed/,
  );

  const violations = db.prepare("PRAGMA foreign_key_check").all();
  assert.deepEqual(violations, []);
  db.close();
});

test("reapplying the address catalog migration preserves data and migration ledger", () => {
  const db = setup();
  seedHierarchy(db);

  db.exec(migration);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM provinces").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM districts").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM neighborhoods").get().n, 1);
  assert.deepEqual(
    db.prepare("SELECT id FROM schema_migrations ORDER BY id").all().map((row) => row.id),
    ["0001_control_plane", "0002_address_catalog"],
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.close();
});
