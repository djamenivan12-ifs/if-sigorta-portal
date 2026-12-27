-- Expired, unclaimed uploads are removed from R2 through a retryable queue.
CREATE TABLE IF NOT EXISTS document_cleanup_queue (
  storage_key TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0015_document_cleanup_queue');
