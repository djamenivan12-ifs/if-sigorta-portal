-- D1 migration 0004: automatic immutable rate-change snapshots.
-- The trigger captures the OLD values before a material rate edit. D1 does not
-- expose a PostgreSQL-style per-transaction auth.uid(); trusted Worker services
-- must separately persist the authenticated actor in accounting_operations.
PRAGMA foreign_keys = ON;

CREATE TRIGGER IF NOT EXISTS insurance_cost_rates_capture_history
BEFORE UPDATE OF insurance_company_id, min_age, max_age, duration_years,
                 real_cost_minor, effective_from, is_active
ON insurance_cost_rates
WHEN OLD.insurance_company_id IS NOT NEW.insurance_company_id
  OR OLD.min_age IS NOT NEW.min_age
  OR OLD.max_age IS NOT NEW.max_age
  OR OLD.duration_years IS NOT NEW.duration_years
  OR OLD.real_cost_minor IS NOT NEW.real_cost_minor
  OR OLD.effective_from IS NOT NEW.effective_from
  OR OLD.is_active IS NOT NEW.is_active
BEGIN
  INSERT INTO insurance_cost_rate_history (
    id, insurance_cost_rate_id, insurance_company_id, min_age, max_age,
    duration_years, real_cost_minor, effective_from, is_active, changed_by, changed_at
  ) VALUES (
    lower(hex(randomblob(16))), OLD.id, OLD.insurance_company_id, OLD.min_age,
    OLD.max_age, OLD.duration_years, OLD.real_cost_minor, OLD.effective_from,
    OLD.is_active, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  );
END;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0004_rate_change_history_trigger');
