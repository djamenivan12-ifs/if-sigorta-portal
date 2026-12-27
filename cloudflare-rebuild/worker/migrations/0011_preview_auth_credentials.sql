-- Credentials are provisioned by an operator after identity verification.
-- No passwords or production accounts are imported by this migration.
CREATE TABLE IF NOT EXISTS auth_credentials (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES auth_identities(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 254),
  scheme TEXT NOT NULL CHECK (scheme = 'scrypt-v1'),
  salt_hex TEXT NOT NULL CHECK (length(salt_hex) = 32 AND salt_hex NOT GLOB '*[^0-9a-f]*'),
  hash_hex TEXT NOT NULL CHECK (length(hash_hex) = 64 AND hash_hex NOT GLOB '*[^0-9a-f]*')
);
CREATE TABLE IF NOT EXISTS auth_rate_limits (
  key_hash TEXT PRIMARY KEY NOT NULL CHECK (length(key_hash) = 64),
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL CHECK (hits > 0)
);
CREATE INDEX IF NOT EXISTS auth_rate_limits_window ON auth_rate_limits(window_start);
CREATE TRIGGER IF NOT EXISTS auth_credentials_revoke_update
AFTER UPDATE ON auth_credentials
BEGIN
  UPDATE auth_sessions SET revoked_at = max(issued_at, unixepoch())
  WHERE user_id = OLD.user_id AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS auth_credentials_revoke_delete
AFTER DELETE ON auth_credentials
BEGIN
  UPDATE auth_sessions SET revoked_at = max(issued_at, unixepoch())
  WHERE user_id = OLD.user_id AND revoked_at IS NULL;
END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0011_preview_auth_credentials');
