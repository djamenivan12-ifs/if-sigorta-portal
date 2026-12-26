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
