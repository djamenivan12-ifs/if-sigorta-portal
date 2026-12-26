import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const migrationsDir = join(import.meta.dirname, "../migrations");

function getMigrations() {
  return readdirSync(migrationsDir)
    .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(migrationsDir, name), "utf8") }));
}

test("SQL migration files have unique, contiguous numeric prefixes", () => {
  const migrations = getMigrations();
  assert.ok(migrations.length > 0, "at least one SQL migration must exist");
  const prefixes = migrations.map(({ name }) => Number(name.slice(0, 4)));
  assert.equal(new Set(prefixes).size, prefixes.length, "migration prefixes must be unique");
  assert.deepEqual(prefixes, prefixes.map((_, index) => index + 1), "migration numbering must start at 0001 without gaps");
});

test("all checked-in SQL migrations apply in order to a fresh SQLite database", () => {
  const migrations = getMigrations();
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    for (const migration of migrations) {
      assert.doesNotThrow(() => db.exec(migration.sql), migration.name);
    }
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((row) => row.name);
    for (const expected of ["schema_migrations", "migration_runs", "provinces", "districts", "neighborhoods"]) {
      assert.ok(tables.includes(expected), `missing expected table: ${expected}`);
    }
  } finally {
    db.close();
  }
});

test("all checked-in SQL migrations are safe to reapply to the same test database", () => {
  const migrations = getMigrations();
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    for (const migration of migrations) db.exec(migration.sql);
    for (const migration of migrations) {
      assert.doesNotThrow(() => db.exec(migration.sql), migration.name);
    }
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});
