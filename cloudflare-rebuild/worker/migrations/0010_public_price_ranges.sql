-- Active public grid from insurance_price_ranges; no actual prices seeded.
-- Deferred PostgreSQL overlap constraints are represented by immediate guards.
-- Bulk administrative writes remain disabled until a safe staging/swap design.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS insurance_price_ranges (
  id INTEGER PRIMARY KEY CHECK (id BETWEEN 1 AND 9007199254740991),
  minimum_age INTEGER NOT NULL CHECK (typeof(minimum_age) = 'integer' AND minimum_age >= 0),
  maximum_age INTEGER NOT NULL CHECK (typeof(maximum_age) = 'integer' AND maximum_age >= minimum_age),
  one_year_price_minor INTEGER NOT NULL CHECK (typeof(one_year_price_minor) = 'integer' AND one_year_price_minor BETWEEN 1 AND 99999999999),
  two_year_price_minor INTEGER NOT NULL CHECK (typeof(two_year_price_minor) = 'integer' AND two_year_price_minor BETWEEN 1 AND 99999999999),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS public_price_active_lookup
ON insurance_price_ranges(is_active, minimum_age, maximum_age);

CREATE TRIGGER IF NOT EXISTS public_price_no_overlap_insert
BEFORE INSERT ON insurance_price_ranges WHEN NEW.is_active = 1
BEGIN
  SELECT RAISE(ABORT, 'overlapping active public price range')
  WHERE EXISTS (SELECT 1 FROM insurance_price_ranges AS r
    WHERE r.is_active = 1 AND NEW.minimum_age <= r.maximum_age AND r.minimum_age <= NEW.maximum_age);
END;

CREATE TRIGGER IF NOT EXISTS public_price_no_overlap_update
BEFORE UPDATE OF minimum_age, maximum_age, is_active ON insurance_price_ranges WHEN NEW.is_active = 1
BEGIN
  SELECT RAISE(ABORT, 'overlapping active public price range')
  WHERE EXISTS (SELECT 1 FROM insurance_price_ranges AS r
    WHERE r.id <> OLD.id AND r.is_active = 1 AND NEW.minimum_age <= r.maximum_age AND r.minimum_age <= NEW.maximum_age);
END;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0010_public_price_ranges');
