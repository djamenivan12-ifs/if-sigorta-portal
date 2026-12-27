-- D1 migration 0007: make historical insurer cost-rate snapshots append-only.
-- Rate history is an audit record, not mutable application state. Corrections
-- must be represented by a new rate change; do not edit or delete prior snapshots.
PRAGMA foreign_keys = ON;

-- INSERT OR REPLACE can otherwise replace a row without invoking DELETE
-- triggers when recursive_triggers is disabled. Reject any duplicate history ID
-- at INSERT time so conflict-replacement cannot rewrite an audit snapshot.
CREATE TRIGGER IF NOT EXISTS insurance_cost_rate_history_no_replace
BEFORE INSERT ON insurance_cost_rate_history
WHEN EXISTS (
  SELECT 1 FROM insurance_cost_rate_history WHERE id = NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'insurance cost rate history is immutable');
END;

CREATE TRIGGER IF NOT EXISTS insurance_cost_rate_history_no_update
BEFORE UPDATE ON insurance_cost_rate_history
BEGIN
  SELECT RAISE(ABORT, 'insurance cost rate history is immutable');
END;

CREATE TRIGGER IF NOT EXISTS insurance_cost_rate_history_no_delete
BEFORE DELETE ON insurance_cost_rate_history
BEGIN
  SELECT RAISE(ABORT, 'insurance cost rate history is immutable');
END;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0007_immutable_rate_history');
