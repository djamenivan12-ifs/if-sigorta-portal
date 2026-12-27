-- Private, one-use uploads and atomic direct-request creation.
CREATE TABLE IF NOT EXISTS pending_documents (
  token_sha256 TEXT PRIMARY KEY NOT NULL CHECK (length(token_sha256) = 64),
  storage_key TEXT NOT NULL UNIQUE,
  document_type TEXT NOT NULL CHECK (document_type IN ('passport','kimlik_front','kimlik_back')),
  original_file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg','image/png')),
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pending_documents_expiry ON pending_documents(expires_at);
CREATE TABLE IF NOT EXISTS uploaded_documents (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  document_type TEXT NOT NULL CHECK (document_type IN ('passport','kimlik_front','kimlik_back')),
  storage_key TEXT NOT NULL UNIQUE REFERENCES pending_documents(storage_key),
  original_file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  uploaded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(request_id, document_type)
);
CREATE TABLE IF NOT EXISTS request_identity_claims (
  identity_key TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS request_identity_claims_request ON request_identity_claims(request_id);
CREATE TRIGGER IF NOT EXISTS release_cancelled_request_claims
AFTER UPDATE OF status ON insurance_requests WHEN NEW.status = 'cancelled' AND OLD.status <> 'cancelled'
BEGIN
  DELETE FROM request_identity_claims WHERE request_id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS cancelled_request_no_reopen
BEFORE UPDATE OF status ON insurance_requests WHEN OLD.status = 'cancelled' AND NEW.status <> 'cancelled'
BEGIN
  SELECT RAISE(ABORT, 'cancelled requests cannot be reopened');
END;
CREATE TABLE IF NOT EXISTS request_activity (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  actor_id TEXT REFERENCES auth_identities(id),
  action TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS request_activity_request ON request_activity(request_id, created_at);
CREATE TRIGGER IF NOT EXISTS client_address_hierarchy_insert
BEFORE INSERT ON clients
BEGIN
  SELECT RAISE(ABORT, 'invalid address hierarchy')
  WHERE (NEW.district_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM districts WHERE id=NEW.district_id AND province_id=NEW.province_id))
     OR (NEW.neighborhood_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM neighborhoods WHERE id=NEW.neighborhood_id AND district_id=NEW.district_id));
END;
CREATE TRIGGER IF NOT EXISTS client_address_hierarchy_update
BEFORE UPDATE OF province_id, district_id, neighborhood_id ON clients
BEGIN
  SELECT RAISE(ABORT, 'invalid address hierarchy')
  WHERE (NEW.district_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM districts WHERE id=NEW.district_id AND province_id=NEW.province_id))
     OR (NEW.neighborhood_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM neighborhoods WHERE id=NEW.neighborhood_id AND district_id=NEW.district_id));
END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0014_direct_request_documents');
