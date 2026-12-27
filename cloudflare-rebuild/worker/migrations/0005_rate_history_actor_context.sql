-- D1 migration 0005: transaction-scoped actor context for cost-rate history.
-- The trusted Worker must use one D1 batch, in this order:
--   1. set accounting_rate_actor_context.actor to the authenticated actor,
--   2. update the rate,
--   3. insert accounting_operations,
--   4. clear the actor context.
-- D1 batches are transactional; a failed statement rolls back the whole batch.
-- Do not expose the context table or rate writes through public routes.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounting_rate_actor_context (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  actor TEXT CHECK (actor IS NULL OR length(trim(actor)) > 0)
);

INSERT OR IGNORE INTO accounting_rate_actor_context(singleton_id, actor)
VALUES (1, NULL);

DROP TRIGGER IF EXISTS insurance_cost_rates_capture_history;

CREATE TRIGGER insurance_cost_rates_capture_history
BEFORE UPDATE OF insurance_company_id, min_age, max_age, duration_years, real_cost_minor, effective_from, is_active
ON insurance_cost_rates
WHEN OLD.insurance_company_id IS NOT NEW.insurance_company_id
  OR OLD.min_age IS NOT NEW.min_age
  OR OLD.max_age IS NOT NEW.max_age
  OR OLD.duration_years IS NOT NEW.duration_years
  OR OLD.real_cost_minor IS NOT NEW.real_cost_minor
  OR OLD.effective_from IS NOT NEW.effective_from
  OR OLD.is_active IS NOT NEW.is_active
BEGIN
  SELECT CASE
    WHEN (SELECT actor FROM accounting_rate_actor_context WHERE singleton_id = 1) IS NULL
    THEN RAISE(ABORT, 'rate change requires authenticated actor context')
  END;

  INSERT INTO insurance_cost_rate_history (
    id, insurance_cost_rate_id, insurance_company_id, min_age, max_age,
    duration_years, real_cost_minor, effective_from, is_active, changed_by, changed_at
  ) VALUES (
    lower(hex(randomblob(16))), OLD.id, OLD.insurance_company_id, OLD.min_age,
    OLD.max_age, OLD.duration_years, OLD.real_cost_minor, OLD.effective_from,
    OLD.is_active,
    (SELECT actor FROM accounting_rate_actor_context WHERE singleton_id = 1),
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  );
END;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0005_rate_history_actor_context');
