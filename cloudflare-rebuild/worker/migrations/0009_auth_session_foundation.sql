-- Preview-only identity and opaque session foundation. No users are imported.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS auth_identities (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) BETWEEN 1 AND 128),
  role TEXT NOT NULL CHECK (role IN ('admin', 'agent', 'partner')),
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_sha256 TEXT PRIMARY KEY NOT NULL
    CHECK (length(token_sha256) = 64 AND token_sha256 NOT GLOB '*[^0-9a-f]*'),
  user_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE CASCADE,
  issued_at INTEGER NOT NULL CHECK (typeof(issued_at) = 'integer' AND issued_at >= 0),
  expires_at INTEGER NOT NULL CHECK (typeof(expires_at) = 'integer' AND expires_at > issued_at AND expires_at <= issued_at + 86400),
  revoked_at INTEGER CHECK (revoked_at IS NULL OR (typeof(revoked_at) = 'integer' AND revoked_at >= issued_at))
);
CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);

-- A revoked session cannot be restored or extended by ordinary updates.
CREATE TRIGGER IF NOT EXISTS auth_session_only_revoke
BEFORE UPDATE ON auth_sessions
WHEN NEW.token_sha256 IS NOT OLD.token_sha256 OR NEW.user_id IS NOT OLD.user_id
  OR NEW.issued_at IS NOT OLD.issued_at OR NEW.expires_at IS NOT OLD.expires_at
  OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'session may only be revoked once');
END;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0009_auth_session_foundation');

-- SQLite REPLACE can bypass UPDATE triggers; reject digest reuse explicitly.
CREATE TRIGGER IF NOT EXISTS auth_session_no_replace
BEFORE INSERT ON auth_sessions
WHEN EXISTS (SELECT 1 FROM auth_sessions WHERE token_sha256 = NEW.token_sha256)
BEGIN
  SELECT RAISE(ABORT, 'session digest already exists');
END;

-- Deactivation revokes existing sessions, including if the account is later
-- reactivated. Role changes also require a fresh session.
CREATE TRIGGER IF NOT EXISTS auth_identity_revoke_sessions
AFTER UPDATE OF role, is_active ON auth_identities
WHEN OLD.role IS NOT NEW.role OR (OLD.is_active = 1 AND NEW.is_active = 0)
BEGIN
  UPDATE auth_sessions SET revoked_at = max(issued_at, unixepoch())
  WHERE user_id = OLD.id AND revoked_at IS NULL;
END;
