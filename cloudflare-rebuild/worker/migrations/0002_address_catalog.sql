-- D1 migration 0002: Turkish address catalog.
-- Safe to apply to an isolated preview database. No customer data is included.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS provinces (
  id INTEGER PRIMARY KEY,
  external_id INTEGER UNIQUE,
  name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS provinces_name_idx ON provinces(name COLLATE NOCASE, id);

CREATE TABLE IF NOT EXISTS districts (
  id INTEGER PRIMARY KEY,
  external_id INTEGER UNIQUE,
  province_id INTEGER NOT NULL REFERENCES provinces(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS districts_province_name_idx
  ON districts(province_id, name COLLATE NOCASE, id);

CREATE TABLE IF NOT EXISTS neighborhoods (
  id INTEGER PRIMARY KEY,
  external_id INTEGER UNIQUE,
  district_id INTEGER NOT NULL REFERENCES districts(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS neighborhoods_district_name_idx
  ON neighborhoods(district_id, name COLLATE NOCASE, id);

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0002_address_catalog');
