CREATE TABLE IF NOT EXISTS staff_profiles (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0021_staff_profiles');
