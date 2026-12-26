import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const migration = readFileSync(join(import.meta.dirname, "../migrations/0001_control_plane.sql"), "utf8");

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec(migration);
  return db;
}

test("control-plane migration creates its ledger and migration-run tables", () => {
  const db = setup();
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('schema_migrations','migration_runs') ORDER BY name").all();
  assert.deepEqual(rows.map((row) => row.name), ["migration_runs", "schema_migrations"]);
  assert.equal(db.prepare("SELECT id FROM schema_migrations").get().id, "0001_control_plane");
  db.close();
});

test("control-plane migration can be reapplied without duplicate migration records", () => {
  const db = setup();
  db.exec(migration);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE id='0001_control_plane'").get().n, 1);
  db.close();
});

test("migration run accepts only documented statuses", () => {
  const db = setup();
  db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status) VALUES ('run-1','fixture','sha256:fixture','started')").run();
  db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status) VALUES ('run-2','fixture','sha256:fixture','validated')").run();
  db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status) VALUES ('run-3','fixture','sha256:fixture','failed')").run();
  assert.throws(() => db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status) VALUES ('run-4','fixture','sha256:fixture','complete')").run(), /CHECK constraint failed/);
  db.close();
});

test("migration run rejects negative row counts", () => {
  const db = setup();
  assert.throws(() => db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status, rows_read) VALUES ('run-1','fixture','sha256:fixture','started',-1)").run(), /CHECK constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status, rows_written) VALUES ('run-2','fixture','sha256:fixture','started',-1)").run(), /CHECK constraint failed/);
  db.close();
});

test("migration run status index exists for operational queries", () => {
  const db = setup();
  const index = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='migration_runs_status_started'").get();
  assert.equal(index.name, "migration_runs_status_started");
  db.close();
});

test("migration run requires non-empty identifiers and source checksum", () => {
  const db = setup();
  assert.throws(() => db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status) VALUES ('','fixture','sha256:fixture','started')").run(), /CHECK constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status) VALUES ('run-1','   ','sha256:fixture','started')").run(), /CHECK constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status) VALUES ('run-2','fixture','   ','started')").run(), /CHECK constraint failed/);
  db.close();
});

test("migration run details_json must contain valid JSON when present", () => {
  const db = setup();
  db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status, details_json) VALUES (?, ?, ?, ?, ?)").run("run-1", "fixture", "sha256:fixture", "started", JSON.stringify({ rows: 3 }));
  assert.throws(() => db.prepare("INSERT INTO migration_runs(id, source_name, source_checksum, status, details_json) VALUES ('run-2','fixture','sha256:fixture','started','not-json')").run(), /CHECK constraint failed/);
  db.close();
});


const addressMigration = readFileSync(join(import.meta.dirname, "../migrations/0002_address_catalog.sql"), "utf8");

function setupWithAddressCatalog() {
  const db = setup();
  db.exec(addressMigration);
  return db;
}

test("address catalog migration creates indexed tables and is idempotent", () => {
  const db = setupWithAddressCatalog();
  db.exec(addressMigration);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('provinces','districts','neighborhoods') ORDER BY name").all();
  assert.deepEqual(tables.map((row) => row.name), ["districts", "neighborhoods", "provinces"]);
  const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name IN ('provinces_name_idx','districts_province_name_idx','neighborhoods_district_name_idx') ORDER BY name").all();
  assert.deepEqual(indexes.map((row) => row.name), ["districts_province_name_idx", "neighborhoods_district_name_idx", "provinces_name_idx"]);
  db.close();
});

test("address catalog enforces parent-child foreign keys and safe delete behavior", () => {
  const db = setupWithAddressCatalog();
  assert.throws(() => db.prepare("INSERT INTO districts(id, province_id, name) VALUES (1, 999, 'Missing parent')").run(), /FOREIGN KEY constraint failed/);
  db.prepare("INSERT INTO provinces(id, name) VALUES (1, 'Ankara')").run();
  db.prepare("INSERT INTO districts(id, province_id, name) VALUES (2, 1, 'Çankaya')").run();
  db.prepare("INSERT INTO neighborhoods(id, district_id, name) VALUES (3, 2, 'Kızılay')").run();
  assert.throws(() => db.prepare("DELETE FROM provinces WHERE id = 1").run(), /FOREIGN KEY constraint failed/);
  assert.throws(() => db.prepare("DELETE FROM districts WHERE id = 2").run(), /FOREIGN KEY constraint failed/);
  db.close();
});

test("address catalog rejects blank and duplicate unique values", () => {
  const db = setupWithAddressCatalog();
  assert.throws(() => db.prepare("INSERT INTO provinces(id, name) VALUES (1, '   ')").run(), /CHECK constraint failed/);
  db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (1, 100, 'Ankara')").run();
  assert.throws(() => db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (2, 101, 'Ankara')").run(), /UNIQUE constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO provinces(id, external_id, name) VALUES (3, 100, 'İzmir')").run(), /UNIQUE constraint failed/);
  db.close();
});

test("address catalog updates parent keys through the declared cascade", () => {
  const db = setupWithAddressCatalog();
  db.prepare("INSERT INTO provinces(id, name) VALUES (1, 'Ankara')").run();
  db.prepare("INSERT INTO districts(id, province_id, name) VALUES (2, 1, 'Çankaya')").run();
  db.prepare("UPDATE provinces SET id = 10 WHERE id = 1").run();
  assert.equal(db.prepare("SELECT province_id FROM districts WHERE id = 2").get().province_id, 10);
  db.close();
});
