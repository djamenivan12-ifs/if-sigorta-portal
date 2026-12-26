-- D1 migration 0003: insurer cost-rate foundation.
-- Schema slice only; no production rows are copied and no Worker write route is enabled.
-- Rate writes must be performed by a trusted service that records old values in
-- insurance_cost_rate_history in the same D1 batch before changing a rate.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS insurance_companies (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  business_code TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS accounting_company_name_unique
  ON insurance_companies(lower(trim(name)));

CREATE TRIGGER IF NOT EXISTS insurer_business_code_immutable
BEFORE UPDATE OF business_code ON insurance_companies
WHEN OLD.business_code IS NOT NULL AND NEW.business_code IS NOT OLD.business_code
BEGIN
  SELECT RAISE(ABORT, 'assigned insurer business code is immutable');
END;

CREATE TABLE IF NOT EXISTS insurance_cost_rates (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  insurance_company_id TEXT NOT NULL
    REFERENCES insurance_companies(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  min_age INTEGER NOT NULL CHECK (min_age >= 0),
  max_age INTEGER NOT NULL CHECK (max_age >= min_age AND max_age <= 10000),
  duration_years INTEGER NOT NULL CHECK (duration_years IN (1, 2)),
  real_cost_minor INTEGER NOT NULL CHECK (real_cost_minor >= 0 AND real_cost_minor <= 99999999999),
  effective_from TEXT NOT NULL CHECK (date(effective_from) IS NOT NULL AND date(effective_from) = effective_from),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS insurance_cost_rates_lookup
  ON insurance_cost_rates(insurance_company_id, duration_years, effective_from, is_active, min_age, max_age);

-- PostgreSQL's inclusive int4range overlap exclusion is translated to explicit
-- inclusive interval checks. A plain UNIQUE index would not prevent overlaps.
CREATE TRIGGER IF NOT EXISTS insurance_cost_rates_no_active_overlap_insert
BEFORE INSERT ON insurance_cost_rates
WHEN NEW.is_active = 1
BEGIN
  SELECT RAISE(ABORT, 'overlapping active insurance cost rate')
  WHERE EXISTS (
    SELECT 1 FROM insurance_cost_rates existing
    WHERE existing.insurance_company_id = NEW.insurance_company_id
      AND existing.duration_years = NEW.duration_years
      AND existing.effective_from = NEW.effective_from
      AND existing.is_active = 1
      AND NEW.min_age <= existing.max_age
      AND existing.min_age <= NEW.max_age
  );
END;

CREATE TRIGGER IF NOT EXISTS insurance_cost_rates_no_active_overlap_update
BEFORE UPDATE OF insurance_company_id, min_age, max_age, duration_years, effective_from, is_active
ON insurance_cost_rates
WHEN NEW.is_active = 1
BEGIN
  SELECT RAISE(ABORT, 'overlapping active insurance cost rate')
  WHERE EXISTS (
    SELECT 1 FROM insurance_cost_rates existing
    WHERE existing.id <> NEW.id
      AND existing.insurance_company_id = NEW.insurance_company_id
      AND existing.duration_years = NEW.duration_years
      AND existing.effective_from = NEW.effective_from
      AND existing.is_active = 1
      AND NEW.min_age <= existing.max_age
      AND existing.min_age <= NEW.max_age
  );
END;

CREATE TABLE IF NOT EXISTS insurance_cost_rate_history (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  insurance_cost_rate_id TEXT NOT NULL,
  insurance_company_id TEXT NOT NULL,
  min_age INTEGER NOT NULL,
  max_age INTEGER NOT NULL,
  duration_years INTEGER NOT NULL,
  real_cost_minor INTEGER NOT NULL,
  effective_from TEXT NOT NULL,
  is_active INTEGER NOT NULL CHECK (is_active IN (0, 1)),
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (min_age >= 0 AND max_age >= min_age AND max_age <= 10000),
  CHECK (duration_years IN (1, 2)),
  CHECK (real_cost_minor >= 0 AND real_cost_minor <= 99999999999)
);

CREATE INDEX IF NOT EXISTS insurance_cost_rate_history_rate_changed
  ON insurance_cost_rate_history(insurance_cost_rate_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS accounting_operations (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  actor TEXT NOT NULL CHECK (length(trim(actor)) > 0),
  action TEXT NOT NULL CHECK (length(trim(action)) > 0),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS accounting_operations_actor_created
  ON accounting_operations(actor, created_at DESC);

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0003_insurer_cost_rate_foundation');
