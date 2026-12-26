-- Minimal control-plane schema only. This does NOT replace the production business schema.
-- Apply to a disposable preview D1 database first. Business data migration is a separate gated step.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS migration_runs (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  source_name TEXT NOT NULL CHECK (length(trim(source_name)) > 0),
  source_checksum TEXT NOT NULL CHECK (length(trim(source_checksum)) > 0),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  completed_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('started', 'validated', 'failed')),
  rows_read INTEGER NOT NULL DEFAULT 0 CHECK (rows_read >= 0),
  rows_written INTEGER NOT NULL DEFAULT 0 CHECK (rows_written >= 0),
  details_json TEXT CHECK (details_json IS NULL OR json_valid(details_json))
);

CREATE INDEX IF NOT EXISTS migration_runs_status_started
  ON migration_runs(status, started_at DESC);

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0001_control_plane');
