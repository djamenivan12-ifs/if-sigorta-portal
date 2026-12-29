-- Track first activation separately from session history. No credential material.
CREATE TABLE IF NOT EXISTS partner_enrolments (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES auth_identities(id) ON DELETE CASCADE,
  partner_id TEXT UNIQUE NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  prepared_at INTEGER NOT NULL DEFAULT (unixepoch()),
  activated_at INTEGER
);
CREATE TRIGGER IF NOT EXISTS enrolment_eligible BEFORE INSERT ON partner_enrolments
BEGIN
  SELECT RAISE(ABORT,'ineligible partner') WHERE NOT EXISTS (
    SELECT 1 FROM auth_identities i JOIN auth_credentials c ON c.user_id=i.id
    JOIN partners p ON p.auth_user_id=i.id
    WHERE i.id=NEW.user_id AND p.id=NEW.partner_id AND i.is_active=1 AND i.role='partner'
      AND p.is_active=1 AND lower(trim(p.email))=c.email
      AND NOT EXISTS(SELECT 1 FROM auth_sessions s WHERE s.user_id=i.id)
      AND NOT EXISTS(SELECT 1 FROM account_recovery_events e WHERE e.user_id=i.id AND e.kind='redeemed')
  );
END;
CREATE TRIGGER IF NOT EXISTS enrolment_complete AFTER UPDATE OF hash_hex ON auth_credentials
WHEN OLD.hash_hex IS NOT NEW.hash_hex
BEGIN
  UPDATE partner_enrolments SET activated_at=unixepoch() WHERE user_id=NEW.user_id AND activated_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS partner_recovery_guard BEFORE INSERT ON account_recovery_codes
WHEN EXISTS(SELECT 1 FROM auth_identities WHERE id=NEW.user_id AND role='partner')
BEGIN
  SELECT RAISE(ABORT,'inactive or unlinked partner') WHERE NOT EXISTS(
    SELECT 1 FROM partners p JOIN auth_credentials c ON c.user_id=p.auth_user_id
    WHERE p.auth_user_id=NEW.user_id AND p.is_active=1 AND lower(trim(p.email))=c.email
  );
END;
CREATE TRIGGER IF NOT EXISTS partner_cancel_old_codes AFTER UPDATE OF auth_user_id,is_active,email ON partners
WHEN OLD.auth_user_id IS NOT NEW.auth_user_id OR OLD.is_active IS NOT NEW.is_active OR OLD.email IS NOT NEW.email
BEGIN
  UPDATE account_recovery_codes SET revoked_at=unixepoch()
    WHERE user_id IN(OLD.auth_user_id,NEW.auth_user_id) AND consumed_at IS NULL AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS partner_remove_old_codes AFTER DELETE ON partners
BEGIN
  UPDATE account_recovery_codes SET revoked_at=unixepoch()
    WHERE user_id=OLD.auth_user_id AND consumed_at IS NULL AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS identity_cancel_old_codes AFTER UPDATE OF role,is_active ON auth_identities
WHEN OLD.role IS NOT NEW.role OR OLD.is_active IS NOT NEW.is_active
BEGIN
  UPDATE account_recovery_codes SET revoked_at=unixepoch()
    WHERE (user_id=OLD.id OR issued_by=OLD.id) AND consumed_at IS NULL AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS credential_cancel_on_email AFTER UPDATE OF email ON auth_credentials
WHEN OLD.email IS NOT NEW.email
BEGIN
  UPDATE account_recovery_codes SET revoked_at=unixepoch()
    WHERE user_id=OLD.user_id AND consumed_at IS NULL AND revoked_at IS NULL;
END;
-- Only explicit changes to a different assignee generate mail. No historical backfill.
CREATE TRIGGER IF NOT EXISTS queue_assignment_notice AFTER INSERT ON request_assignment_operations
WHEN NEW.kind='assign' AND NEW.target_id IS NOT NULL AND NEW.previous_id IS NOT NEW.target_id AND NEW.actor_id<>NEW.target_id
BEGIN
  INSERT OR IGNORE INTO notification_outbox(id,event_key,request_id,template)
    VALUES(lower(hex(randomblob(16))),'assignment:'||NEW.id,NEW.request_id,'assignment_email');
END;
CREATE TRIGGER IF NOT EXISTS cancel_assignment_on_email AFTER UPDATE OF email ON auth_credentials
WHEN OLD.email IS NOT NEW.email
BEGIN
  UPDATE notification_outbox SET status='failed',last_error='recipient_changed'
  WHERE status='pending' AND template='assignment_email'
    AND event_key IN (SELECT 'assignment:'||id FROM request_assignment_operations WHERE target_id=NEW.user_id);
END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0030_access_delivery');
