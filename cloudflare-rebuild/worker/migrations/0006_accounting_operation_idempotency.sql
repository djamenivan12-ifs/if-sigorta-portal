-- D1 migration 0006: optional idempotency keys for accounting operations.
-- Existing operations remain valid with NULL keys. Every new mutation service
-- must supply a stable, scoped operation_key and handle unique conflicts by
-- returning the previously recorded result rather than repeating side effects.
-- The key is deliberately opaque here; authorization and key scoping belong to
-- the trusted service, not to public request payloads.
PRAGMA foreign_keys = ON;

ALTER TABLE accounting_operations
  ADD COLUMN operation_key TEXT
  CHECK (operation_key IS NULL OR length(trim(operation_key)) BETWEEN 1 AND 200);

CREATE UNIQUE INDEX IF NOT EXISTS accounting_operations_operation_key_unique
  ON accounting_operations(operation_key)
  WHERE operation_key IS NOT NULL;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0006_accounting_operation_idempotency');
