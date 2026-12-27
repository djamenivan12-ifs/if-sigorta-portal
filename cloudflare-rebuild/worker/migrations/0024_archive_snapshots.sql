-- Non-destructive, verified snapshots of cancelled requests. Live records remain intact.
CREATE TABLE IF NOT EXISTS document_integrity (
  storage_key TEXT PRIMARY KEY NOT NULL,
  sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*')
);
CREATE TRIGGER IF NOT EXISTS document_integrity_no_update BEFORE UPDATE ON document_integrity
BEGIN SELECT RAISE(ABORT,'document checksum is immutable'); END;
CREATE TABLE IF NOT EXISTS archive_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  request_code TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  file_count INTEGER NOT NULL CHECK(file_count BETWEEN 0 AND 30),
  actor_id TEXT REFERENCES auth_identities(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(request_id,sha256)
);
CREATE INDEX IF NOT EXISTS archive_snapshots_request ON archive_snapshots(request_id,created_at DESC);
CREATE TABLE IF NOT EXISTS archive_snapshot_failures (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  attempts INTEGER NOT NULL CHECK(attempts>0),
  retry_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS archive_snapshot_no_update BEFORE UPDATE ON archive_snapshots
BEGIN SELECT RAISE(ABORT,'archive snapshots are immutable'); END;
CREATE TRIGGER IF NOT EXISTS archive_snapshot_no_delete BEFORE DELETE ON archive_snapshots
BEGIN SELECT RAISE(ABORT,'archive snapshots are immutable'); END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0024_archive_snapshots');
