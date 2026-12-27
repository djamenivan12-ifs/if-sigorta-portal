-- One-use recovery codes are stored only as SHA-256 digests.
CREATE TABLE IF NOT EXISTS account_recovery_codes (
  token_sha256 TEXT PRIMARY KEY NOT NULL CHECK(length(token_sha256)=64 AND token_sha256 NOT GLOB '*[^0-9a-f]*'),
  user_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE CASCADE,
  issued_by TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+1800),
  consumed_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS recovery_codes_user ON account_recovery_codes(user_id,consumed_at);
CREATE TRIGGER IF NOT EXISTS recovery_issue_guard BEFORE INSERT ON account_recovery_codes
BEGIN
  SELECT RAISE(ABORT,'invalid recovery issuer') WHERE NOT EXISTS (
    SELECT 1 FROM auth_identities a JOIN auth_identities u ON u.id=NEW.user_id
    JOIN auth_credentials c ON c.user_id=u.id WHERE a.id=NEW.issued_by AND a.role='admin' AND a.is_active=1 AND u.is_active=1
  );
END;
CREATE TABLE IF NOT EXISTS account_recovery_events (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK(kind IN ('issued','redeemed')),
  created_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS recovery_issue_event AFTER INSERT ON account_recovery_codes
BEGIN INSERT INTO account_recovery_events VALUES(lower(hex(randomblob(16))),NEW.user_id,NEW.issued_by,'issued',NEW.issued_at); END;
CREATE TRIGGER IF NOT EXISTS recovery_redeem_event AFTER UPDATE OF consumed_at ON account_recovery_codes
WHEN OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL
BEGIN INSERT INTO account_recovery_events VALUES(lower(hex(randomblob(16))),NEW.user_id,NEW.user_id,'redeemed',NEW.consumed_at); END;
CREATE TRIGGER IF NOT EXISTS recovery_event_no_update BEFORE UPDATE ON account_recovery_events
BEGIN SELECT RAISE(ABORT,'recovery events are immutable'); END;
CREATE TRIGGER IF NOT EXISTS recovery_event_no_delete BEFORE DELETE ON account_recovery_events
BEGIN SELECT RAISE(ABORT,'recovery events are immutable'); END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0025_account_recovery');
