import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const snapshotPath = join(import.meta.dirname, "../../exports/production-schema-metadata-2026-12-27.json");
const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));

test("production schema metadata snapshot has the expected bounded scope", () => {
  assert.equal(snapshot.source_kind, "read-only Supabase metadata; no business rows selected");
  assert.equal(snapshot.table_count, 44);
  assert.equal(snapshot.tables.length, 44);
  assert.equal(snapshot.column_count, 345);
  assert.equal(snapshot.tables.reduce((sum, table) => sum + table.columns.length, 0), 345);
  assert.equal(snapshot.tables.filter(table => table.rls_enabled).length, 44);
  assert.equal(snapshot.migration_ledger.length, 16);
  assert.match(snapshot.completeness, /not transactionally consistent/);
});

test("schema metadata has unique tables, columns, and migration ledger versions", () => {
  const tableNames = snapshot.tables.map(table => table.name);
  assert.equal(new Set(tableNames).size, tableNames.length);

  for (const table of snapshot.tables) {
    const columnNames = table.columns.map(column => column.name);
    assert.ok(columnNames.length > 0, table.name + " must contain columns");
    assert.equal(new Set(columnNames).size, columnNames.length, table.name + " has duplicate columns");
    for (const key of table.primary_keys) {
      assert.ok(columnNames.includes(key), table.name + " primary key references missing column " + key);
    }
    for (const fk of table.foreign_keys) {
      assert.ok(fk.columns.length > 0 && fk.columns.length === fk.target_columns.length, table.name + " has malformed FK " + fk.name);
      for (const column of fk.columns) {
        assert.ok(columnNames.includes(column), table.name + " FK references missing source column " + column);
      }
      const target = snapshot.tables.find(candidate => candidate.name === fk.target_table);
      if (target) {
        for (const column of fk.target_columns) {
          assert.ok(target.columns.some(candidate => candidate.name === column), fk.name + " references missing target column " + column);
        }
      } else {
        // The snapshot intentionally contains public-schema tables only. Cross-schema
        // targets such as auth.users are valid external dependencies, not missing public tables.
        assert.match(fk.target_table, /^[a-z_][a-z0-9_]*\\.[a-z_][a-z0-9_]*$/i);
      }
    }
  }

  const versions = snapshot.migration_ledger.map(migration => migration.version);
  assert.equal(new Set(versions).size, versions.length);
  assert.ok(snapshot.migration_ledger.every(migration => /^\\d{14}$/.test(migration.version) && migration.name));
});

test("schema metadata contains metadata fields only, never row payloads", () => {
  for (const table of snapshot.tables) {
    assert.deepEqual(Object.keys(table).sort(), ["columns", "foreign_keys", "name", "primary_keys", "reported_rows", "rls_enabled"].sort());
    for (const column of table.columns) {
      assert.deepEqual(Object.keys(column).sort(), ["check", "data_type", "default_value", "format", "identity", "name", "nullable", "unique"].sort());
    }
  }
});
