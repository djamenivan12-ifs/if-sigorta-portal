-- D1 migration 0006: idempotency registry for accounting operations.
-- A separate registry keeps this migration safely re-applicable in SQLite/D1
-- without ALTER TABLE ADD COLUMN (which is not idempotent across re-runs).
-- New mutation services must insert the registry entry and accounting operation
-- in the same transaction as the business state change.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounting_operation_idempotency (
  operation_key TEXT PRIMARY KEY NOT NULL
    CHECK (length(trim(operation_key)) BETWEEN 1 AND 200),
  accounting_operation_id TEXT NOT NULL UNIQUE
    REFERENCES accounting_operations(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS accounting_operation_idempotency_created
  ON accounting_operation_idempotency(created_at DESC);

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0006_accounting_operation_idempotency');
