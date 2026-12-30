-- Isolated observation of the manual payment flow. No customer payload, provider
-- calls, locks on requests, dispatch, backfill, or writes to the business tables.
CREATE TABLE IF NOT EXISTS if_auto_settings (
  singleton INTEGER PRIMARY KEY CHECK (singleton=1),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  worker_ready INTEGER NOT NULL CHECK (worker_ready IN (0,1)),
  revision INTEGER NOT NULL CHECK (revision BETWEEN 0 AND 9007199254740991)
) STRICT;
INSERT OR IGNORE INTO if_auto_settings VALUES (1,0,0,0);
CREATE TRIGGER IF NOT EXISTS if_auto_revision_guard BEFORE UPDATE ON if_auto_settings
WHEN NEW.revision<>OLD.revision+1 OR
     (NEW.enabled=OLD.enabled AND NEW.worker_ready=OLD.worker_ready)
BEGIN SELECT RAISE(ABORT,'invalid IF AUTO revision'); END;
CREATE TRIGGER IF NOT EXISTS if_auto_settings_keep BEFORE DELETE ON if_auto_settings
BEGIN SELECT RAISE(ABORT,'retain IF AUTO revision'); END;

-- An observation is evidence of a new payment transition, never authority to
-- issue. Keep only local identifiers. A missing observation cannot be inferred
-- from a request's current status (in particular for imported payments).
CREATE TABLE IF NOT EXISTS if_auto_observations (
  request_id TEXT PRIMARY KEY NOT NULL,
  decision_id TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  source TEXT NOT NULL CHECK(source IN ('direct','partner')),
  partner_id TEXT,
  observed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS if_auto_decisions ON payment_decision_operations(payment_id,action);

-- Single, ordered reason per confirmed request. The same checks run at entry
-- and on every read. Human work and past refunds require manual review even
-- when an assignment was subsequently removed or a refund was voided.
CREATE VIEW IF NOT EXISTS if_auto_review AS
SELECT r.id request_id, r.source, r.partner_id, r.calculated_price_minor amount_minor,
  p.id payment_id,
  CASE
    WHEN r.assigned_agent_id IS NOT NULL OR r.assigned_at IS NOT NULL OR
      EXISTS(SELECT 1 FROM request_assignment_operations a WHERE a.request_id=r.id AND a.target_id IS NOT NULL)
      THEN 'assigned'
    WHEN r.insurance_company_id IS NOT NULL OR r.insurance_company_selected_at IS NOT NULL OR
      r.actual_insurance_cost_minor IS NOT NULL OR r.insurance_cost_rate_id IS NOT NULL OR
      r.policy_start_date IS NOT NULL OR r.policy_end_date IS NOT NULL OR
      EXISTS(SELECT 1 FROM insurance_policies f WHERE f.request_id=r.id)
      THEN 'policy'
    WHEN p.id IS NULL OR p.status<>'confirmed' OR p.expected_amount_minor<>r.calculated_price_minor
      OR r.calculated_price_minor<=0 OR p.verified_at IS NULL OR p.verified_by IS NULL
      THEN 'payment'
    WHEN EXISTS(SELECT 1 FROM client_refunds f WHERE f.payment_id=p.id) THEN 'refund'
    WHEN r.source='partner' AND NOT EXISTS(
      SELECT 1 FROM partners b JOIN auth_identities i ON i.id=b.auth_user_id
      WHERE b.id=r.partner_id AND b.is_active=1 AND i.is_active=1 AND i.role='partner'
    ) THEN 'partner_inactive'
    ELSE 'clear'
  END reason
FROM insurance_requests r LEFT JOIN payments p ON p.request_id=r.id
WHERE r.status='payment_confirmed';

-- The payment decision trigger confirms the payment before changing the
-- request. Require this exact decision, with an unchanged amount and actor.
CREATE TRIGGER IF NOT EXISTS if_auto_observe_confirmation AFTER UPDATE OF status ON insurance_requests
WHEN OLD.status='payment_review' AND NEW.status='payment_confirmed'
  AND EXISTS(SELECT 1 FROM if_auto_settings WHERE singleton=1 AND enabled=1 AND worker_ready=1)
BEGIN
  INSERT OR IGNORE INTO if_auto_observations(request_id,decision_id,revision,amount_minor,source,partner_id)
  SELECT v.request_id,d.id,s.revision,v.amount_minor,v.source,v.partner_id
  FROM if_auto_review v JOIN payments p ON p.id=v.payment_id
    JOIN payment_decision_operations d ON d.payment_id=p.id AND d.request_id=v.request_id
      AND d.action='confirm_payment' AND d.created_at=p.verified_at
      AND d.actor_id=p.verified_by AND d.submitted_at=p.submitted_at
    JOIN if_auto_settings s ON s.singleton=1 AND s.enabled=1 AND s.worker_ready=1
  WHERE v.request_id=NEW.id AND v.reason='clear';
END;

CREATE VIEW IF NOT EXISTS if_auto_inbox AS
SELECT v.source,v.reason,
  CASE WHEN v.reason='clear' AND s.enabled=1 AND s.worker_ready=1 AND o.revision=s.revision
    AND o.amount_minor=v.amount_minor AND o.source=v.source AND o.partner_id IS v.partner_id
    AND EXISTS(SELECT 1 FROM payment_decision_operations d JOIN payments p ON p.id=d.payment_id
      WHERE d.id=o.decision_id AND d.request_id=v.request_id AND p.id=v.payment_id
        AND d.action='confirm_payment' AND d.created_at=p.verified_at
        AND d.actor_id=p.verified_by AND d.submitted_at=p.submitted_at)
    THEN 1 ELSE 0 END queued
FROM if_auto_review v JOIN if_auto_settings s ON s.singleton=1
LEFT JOIN if_auto_observations o ON o.request_id=v.request_id;

INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0031_if_auto_observation');
