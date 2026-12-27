-- D1 migration 0008: make accounting audit records and idempotency bindings append-only.
-- A correction is a new operation; never rewrite the actor, payload, result, or key
-- associated with an already committed accounting operation.
PRAGMA foreign_keys = ON;

CREATE TRIGGER IF NOT EXISTS accounting_operations_no_update
BEFORE UPDATE ON accounting_operations
BEGIN
  SELECT RAISE(ABORT, 'accounting operations are immutable');
END;

CREATE TRIGGER IF NOT EXISTS accounting_operations_no_delete
BEFORE DELETE ON accounting_operations
BEGIN
  SELECT RAISE(ABORT, 'accounting operations are immutable');
END;

CREATE TRIGGER IF NOT EXISTS accounting_operations_no_replace
BEFORE INSERT ON accounting_operations
WHEN EXISTS (
  SELECT 1 FROM accounting_operations WHERE id = NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'accounting operations are immutable');
END;

CREATE TRIGGER IF NOT EXISTS accounting_operation_idempotency_no_update
BEFORE UPDATE ON accounting_operation_idempotency
BEGIN
  SELECT RAISE(ABORT, 'accounting operation idempotency keys are immutable');
END;

CREATE TRIGGER IF NOT EXISTS accounting_operation_idempotency_no_delete
BEFORE DELETE ON accounting_operation_idempotency
BEGIN
  SELECT RAISE(ABORT, 'accounting operation idempotency keys are immutable');
END;

CREATE TRIGGER IF NOT EXISTS accounting_operation_idempotency_no_replace
BEFORE INSERT ON accounting_operation_idempotency
WHEN EXISTS (
  SELECT 1 FROM accounting_operation_idempotency WHERE operation_key = NEW.operation_key
     OR accounting_operation_id = NEW.accounting_operation_id
)
BEGIN
  SELECT RAISE(ABORT, 'accounting operation idempotency keys are immutable');
END;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0008_immutable_accounting_ledger');
