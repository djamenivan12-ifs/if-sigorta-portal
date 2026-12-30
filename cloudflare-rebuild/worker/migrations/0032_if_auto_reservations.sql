-- The migration alone cannot enable reservations. A preview operator must
-- opt into one specific revision; closing either intake gate invalidates it.
CREATE TABLE IF NOT EXISTS if_auto_preview_control (
  scope TEXT PRIMARY KEY CHECK(scope='if-sigorta-preview'),
  revision INTEGER NOT NULL CHECK(revision>0)
) STRICT;
CREATE TABLE IF NOT EXISTS if_auto_reservations (
  id TEXT PRIMARY KEY CHECK(length(id)=32 AND id NOT GLOB '*[^a-f0-9]*'),
  request_id TEXT NOT NULL UNIQUE,
  decision_id TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL CHECK(revision>0),
  reserved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  released_at TEXT,
  released_by TEXT,
  CHECK ((released_at IS NULL)=(released_by IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS if_auto_open ON if_auto_reservations(reserved_at,id) WHERE released_at IS NULL;

-- Capture only NEW observations, inside the payment decision transaction.
-- No polling of historical payments and no second claim on a released case.
CREATE TRIGGER IF NOT EXISTS if_auto_reserve AFTER INSERT ON if_auto_observations
WHEN EXISTS(SELECT 1 FROM if_auto_preview_control WHERE revision=NEW.revision)
BEGIN
  INSERT INTO if_auto_reservations(id,request_id,decision_id,revision)
  SELECT lower(hex(randomblob(16))),NEW.request_id,NEW.decision_id,NEW.revision
  FROM if_auto_settings s WHERE s.singleton=1 AND s.enabled=1 AND s.worker_ready=1
    AND s.revision=NEW.revision AND NOT EXISTS(
      SELECT 1 FROM if_auto_reservations WHERE request_id=NEW.request_id
    );
END;
CREATE TRIGGER IF NOT EXISTS if_auto_reservation_guard BEFORE INSERT ON if_auto_reservations
BEGIN
  SELECT RAISE(ABORT,'invalid IF AUTO reservation') WHERE NEW.released_at IS NOT NULL
    OR EXISTS(SELECT 1 FROM if_auto_reservations WHERE request_id=NEW.request_id OR id=NEW.id OR decision_id=NEW.decision_id)
    OR NOT EXISTS(
      SELECT 1 FROM if_auto_observations o JOIN if_auto_settings s ON s.singleton=1 AND s.revision=o.revision
      JOIN if_auto_preview_control g ON g.revision=s.revision
      JOIN if_auto_review v ON v.request_id=o.request_id
      JOIN payment_decision_operations d ON d.id=o.decision_id AND d.request_id=o.request_id
      JOIN payments p ON p.id=d.payment_id AND p.id=v.payment_id
      WHERE o.request_id=NEW.request_id AND o.decision_id=NEW.decision_id AND o.revision=NEW.revision
        AND s.enabled=1 AND s.worker_ready=1 AND v.reason='clear'
        AND v.amount_minor=o.amount_minor AND v.source=o.source AND v.partner_id IS o.partner_id
        AND d.action='confirm_payment' AND d.created_at=p.verified_at AND d.actor_id=p.verified_by
        AND d.submitted_at=p.submitted_at
    );
END;

-- This version has no purchase operation. The only transition is an explicit
-- pre-purchase handover to an active admin, even after a restart or stop.
CREATE TRIGGER IF NOT EXISTS if_auto_handover_guard BEFORE UPDATE ON if_auto_reservations
WHEN OLD.released_at IS NOT NULL OR NEW.released_at IS NULL OR NEW.released_at<OLD.reserved_at
  OR NEW.id<>OLD.id OR NEW.request_id<>OLD.request_id OR NEW.revision<>OLD.revision
  OR NEW.decision_id<>OLD.decision_id OR NEW.reserved_at<>OLD.reserved_at
  OR NOT EXISTS(SELECT 1 FROM auth_identities WHERE id=NEW.released_by AND role='admin' AND is_active=1)
BEGIN SELECT RAISE(ABORT,'invalid IF AUTO handover'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_reservation_keep BEFORE DELETE ON if_auto_reservations
BEGIN SELECT RAISE(ABORT,'retain reservation history'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_handover_history AFTER UPDATE ON if_auto_reservations
BEGIN
  INSERT INTO request_activity(id,request_id,actor_id,action)
  VALUES(lower(hex(randomblob(16))),NEW.request_id,NEW.released_by,'if_auto_manual_handover');
END;

-- Guard the authoritative rows, including mutations from the manual API.
CREATE TRIGGER IF NOT EXISTS if_auto_lock_request BEFORE UPDATE ON insurance_requests
WHEN EXISTS(SELECT 1 FROM if_auto_reservations WHERE request_id=OLD.id AND released_at IS NULL)
BEGIN SELECT RAISE(ABORT,'if_auto_reserved'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_keep_request BEFORE DELETE ON insurance_requests
WHEN EXISTS(SELECT 1 FROM if_auto_reservations WHERE request_id=OLD.id AND released_at IS NULL)
BEGIN SELECT RAISE(ABORT,'if_auto_reserved'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_lock_payment BEFORE UPDATE ON payments
WHEN EXISTS(SELECT 1 FROM if_auto_reservations WHERE request_id IN (OLD.request_id,NEW.request_id) AND released_at IS NULL)
BEGIN SELECT RAISE(ABORT,'if_auto_reserved'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_keep_payment BEFORE DELETE ON payments
WHEN EXISTS(SELECT 1 FROM if_auto_reservations WHERE request_id=OLD.request_id AND released_at IS NULL)
BEGIN SELECT RAISE(ABORT,'if_auto_reserved'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_lock_refund BEFORE INSERT ON client_refunds
WHEN EXISTS(SELECT 1 FROM if_auto_reservations WHERE request_id=NEW.request_id AND released_at IS NULL)
BEGIN SELECT RAISE(ABORT,'if_auto_reserved'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_lock_policy BEFORE INSERT ON insurance_policies
WHEN EXISTS(SELECT 1 FROM if_auto_reservations WHERE request_id=NEW.request_id AND released_at IS NULL)
BEGIN SELECT RAISE(ABORT,'if_auto_reserved'); END;

-- The optional operator report contains no identity, credential, customer
-- reference or balance. It only describes a finished, closed browser check.
CREATE TABLE IF NOT EXISTS if_auto_skyline_checks (
  id TEXT PRIMARY KEY CHECK(length(id)=36),
  outcome TEXT NOT NULL CHECK(outcome IN ('verified_closed','unconfirmed_closed')),
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS if_auto_last_check ON if_auto_skyline_checks(checked_at DESC);

-- Separate job state from the original event log. A released reservation
-- stays manual. An active hold survives changes to settings and partner state.
CREATE VIEW IF NOT EXISTS if_auto_dispatch AS
SELECT v.source,
  CASE WHEN h.id IS NOT NULL THEN CASE WHEN h.released_at IS NULL THEN 'reserved' ELSE 'handover' END
    ELSE v.reason END reason,
  CASE WHEN h.id IS NULL AND v.reason='clear' AND s.enabled=1 AND s.worker_ready=1 AND o.revision=s.revision
    AND o.amount_minor=v.amount_minor AND o.source=v.source AND o.partner_id IS v.partner_id
    AND EXISTS(SELECT 1 FROM payment_decision_operations d JOIN payments p ON p.id=d.payment_id
      WHERE d.id=o.decision_id AND d.request_id=v.request_id AND p.id=v.payment_id
        AND d.action='confirm_payment' AND d.created_at=p.verified_at
        AND d.actor_id=p.verified_by AND d.submitted_at=p.submitted_at)
    THEN 1 ELSE 0 END queued
FROM if_auto_review v JOIN if_auto_settings s ON s.singleton=1
LEFT JOIN if_auto_observations o ON o.request_id=v.request_id
LEFT JOIN if_auto_reservations h ON h.request_id=v.request_id;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0032_if_auto_reservations');
