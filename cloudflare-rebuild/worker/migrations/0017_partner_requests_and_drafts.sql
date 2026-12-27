CREATE TABLE IF NOT EXISTS partner_price_ranges (
  id INTEGER PRIMARY KEY,
  partner_id TEXT NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
  minimum_age INTEGER NOT NULL CHECK (minimum_age>=0),
  maximum_age INTEGER NOT NULL CHECK (maximum_age>=minimum_age AND maximum_age<=120),
  one_year_price_minor INTEGER NOT NULL CHECK (one_year_price_minor BETWEEN 1 AND 99999999999),
  two_year_price_minor INTEGER NOT NULL CHECK (two_year_price_minor BETWEEN 1 AND 99999999999),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  UNIQUE(partner_id,minimum_age,maximum_age)
);
CREATE INDEX IF NOT EXISTS partner_price_lookup ON partner_price_ranges(partner_id,is_active,minimum_age,maximum_age);
CREATE TRIGGER IF NOT EXISTS partner_price_overlap_insert BEFORE INSERT ON partner_price_ranges WHEN NEW.is_active=1
BEGIN SELECT RAISE(ABORT,'overlapping partner price range') WHERE EXISTS (
  SELECT 1 FROM partner_price_ranges p WHERE p.partner_id=NEW.partner_id AND p.is_active=1
  AND NEW.minimum_age<=p.maximum_age AND p.minimum_age<=NEW.maximum_age); END;
CREATE TRIGGER IF NOT EXISTS partner_price_overlap_update BEFORE UPDATE ON partner_price_ranges WHEN NEW.is_active=1
BEGIN SELECT RAISE(ABORT,'overlapping partner price range') WHERE EXISTS (
  SELECT 1 FROM partner_price_ranges p WHERE p.id<>OLD.id AND p.partner_id=NEW.partner_id AND p.is_active=1
  AND NEW.minimum_age<=p.maximum_age AND p.minimum_age<=NEW.maximum_age); END;
CREATE TABLE IF NOT EXISTS partner_request_drafts (
  partner_id TEXT PRIMARY KEY NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
  payload TEXT NOT NULL CHECK (json_valid(payload) AND json_type(payload)='object' AND length(CAST(payload AS BLOB))<=32768),
  version INTEGER NOT NULL CHECK (version>0),
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pending_document_owners (
  token_sha256 TEXT PRIMARY KEY NOT NULL REFERENCES pending_documents(token_sha256) ON DELETE CASCADE,
  partner_id TEXT NOT NULL REFERENCES partners(id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS partner_submission_operations (
  partner_id TEXT NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
  submission_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  fingerprint TEXT NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  PRIMARY KEY(partner_id,submission_id)
);
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0017_partner_requests_and_drafts');
