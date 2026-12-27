CREATE TABLE IF NOT EXISTS service_settings (
  kind TEXT PRIMARY KEY NOT NULL CHECK (kind IN ('bank','contact')),
  value_json TEXT NOT NULL CHECK (json_valid(value_json) AND json_type(value_json)='object'),
  version INTEGER NOT NULL CHECK (version>0),
  updated_by TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0020_service_settings');
