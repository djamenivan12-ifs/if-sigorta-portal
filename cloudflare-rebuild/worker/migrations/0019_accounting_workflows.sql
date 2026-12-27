CREATE TABLE IF NOT EXISTS insurer_cash_entries (
  id TEXT PRIMARY KEY NOT NULL,
  operation_id TEXT NOT NULL UNIQUE REFERENCES accounting_operations(id) ON DELETE RESTRICT,
  company_id TEXT NOT NULL REFERENCES insurance_companies(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('deposit','withdrawal')),
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 99999999999),
  entry_date TEXT NOT NULL CHECK (date(entry_date) IS NOT NULL AND date(entry_date)=entry_date),
  reason TEXT,
  reference TEXT,
  payment_method TEXT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (kind='deposit' OR length(trim(coalesce(reason,''))) BETWEEN 1 AND 1000)
);
CREATE INDEX IF NOT EXISTS insurer_cash_company_date ON insurer_cash_entries(company_id,entry_date);
CREATE TABLE IF NOT EXISTS insurer_withdrawal_cancellations (
  entry_id TEXT PRIMARY KEY NOT NULL REFERENCES insurer_cash_entries(id) ON DELETE RESTRICT,
  operation_id TEXT NOT NULL UNIQUE REFERENCES accounting_operations(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  cancelled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER IF NOT EXISTS insurer_cash_admin BEFORE INSERT ON insurer_cash_entries
BEGIN
  SELECT RAISE(ABORT,'admin required') WHERE NOT EXISTS (SELECT 1 FROM auth_identities WHERE id=NEW.actor_id AND role='admin' AND is_active=1);
  SELECT RAISE(ABORT,'inactive company') WHERE NOT EXISTS (SELECT 1 FROM insurance_companies WHERE id=NEW.company_id AND is_active=1);
  SELECT RAISE(ABORT,'insufficient balance') WHERE NEW.kind='withdrawal' AND (
    EXISTS (SELECT 1 FROM insurance_requests r WHERE r.insurance_company_id=NEW.company_id AND r.status='policy_available'
      AND (r.actual_insurance_cost_minor IS NULL OR r.insurance_company_selected_at IS NULL))
    OR NEW.amount_minor > (
      coalesce((SELECT sum(amount_minor) FROM insurer_cash_entries WHERE company_id=NEW.company_id AND kind='deposit' AND entry_date<=NEW.entry_date),0)
      -coalesce((SELECT sum(e.amount_minor) FROM insurer_cash_entries e WHERE e.company_id=NEW.company_id AND e.kind='withdrawal' AND e.entry_date<=NEW.entry_date
        AND NOT EXISTS (SELECT 1 FROM insurer_withdrawal_cancellations c WHERE c.entry_id=e.id AND date(c.cancelled_at,'+3 hours')<=NEW.entry_date)),0)
      -coalesce((SELECT sum(actual_insurance_cost_minor) FROM insurance_requests WHERE insurance_company_id=NEW.company_id AND status='policy_available'
        AND date(insurance_company_selected_at,'+3 hours')<=NEW.entry_date),0))
    OR NEW.amount_minor > (
      coalesce((SELECT sum(amount_minor) FROM insurer_cash_entries WHERE company_id=NEW.company_id AND kind='deposit' AND entry_date<=date('now','+3 hours')),0)
      -coalesce((SELECT sum(e.amount_minor) FROM insurer_cash_entries e WHERE e.company_id=NEW.company_id AND e.kind='withdrawal' AND e.entry_date<=date('now','+3 hours')
        AND NOT EXISTS (SELECT 1 FROM insurer_withdrawal_cancellations c WHERE c.entry_id=e.id)),0)
      -coalesce((SELECT sum(actual_insurance_cost_minor) FROM insurance_requests WHERE insurance_company_id=NEW.company_id AND status='policy_available'
        AND date(insurance_company_selected_at,'+3 hours')<=date('now','+3 hours')),0))
  );
END;
CREATE TRIGGER IF NOT EXISTS insurer_cash_no_update BEFORE UPDATE ON insurer_cash_entries
BEGIN SELECT RAISE(ABORT,'cash history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS insurer_cash_no_delete BEFORE DELETE ON insurer_cash_entries
BEGIN SELECT RAISE(ABORT,'cash history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS insurer_cancel_guard BEFORE INSERT ON insurer_withdrawal_cancellations
BEGIN SELECT RAISE(ABORT,'invalid cancellation') WHERE NOT EXISTS (
  SELECT 1 FROM insurer_cash_entries e JOIN auth_identities a ON a.id=NEW.actor_id
  WHERE e.id=NEW.entry_id AND e.kind='withdrawal' AND a.role='admin' AND a.is_active=1); END;
CREATE TRIGGER IF NOT EXISTS insurer_cancel_no_update BEFORE UPDATE ON insurer_withdrawal_cancellations
BEGIN SELECT RAISE(ABORT,'cancellation history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS insurer_cancel_no_delete BEFORE DELETE ON insurer_withdrawal_cancellations
BEGIN SELECT RAISE(ABORT,'cancellation history is immutable'); END;
CREATE TABLE IF NOT EXISTS refund_proof_objects (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  storage_key TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg','image/png')),
  state TEXT NOT NULL CHECK (state IN ('staged','adopted')),
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS client_refunds (
  id TEXT PRIMARY KEY NOT NULL,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 99999999999),
  refund_date TEXT NOT NULL CHECK (date(refund_date) IS NOT NULL AND date(refund_date)=refund_date),
  method TEXT NOT NULL CHECK (method IN ('bank_transfer','cash','card','other')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  reference TEXT NOT NULL CHECK (length(trim(reference)) BETWEEN 1 AND 200),
  proof_object_id TEXT REFERENCES refund_proof_objects(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS client_refund_voids (
  refund_id TEXT PRIMARY KEY NOT NULL REFERENCES client_refunds(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  voided_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS refunds_payment ON client_refunds(payment_id);
CREATE TRIGGER IF NOT EXISTS refund_guard BEFORE INSERT ON client_refunds
BEGIN
  SELECT RAISE(ABORT,'invalid refund') WHERE NOT EXISTS (
    SELECT 1 FROM payments p JOIN auth_identities a ON a.id=NEW.actor_id
    WHERE p.id=NEW.payment_id AND p.request_id=NEW.request_id AND p.status='confirmed' AND p.verified_at IS NOT NULL
      AND a.role='admin' AND a.is_active=1 AND NEW.refund_date>=date(p.verified_at,'+3 hours')
      AND NEW.refund_date<=date('now','+3 hours')
      AND NEW.amount_minor+coalesce((SELECT sum(f.amount_minor) FROM client_refunds f WHERE f.payment_id=p.id
        AND NOT EXISTS (SELECT 1 FROM client_refund_voids v WHERE v.refund_id=f.id)),0)<=p.expected_amount_minor
  );
END;
CREATE TRIGGER IF NOT EXISTS refund_no_update BEFORE UPDATE ON client_refunds
BEGIN SELECT RAISE(ABORT,'refund history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS refund_no_delete BEFORE DELETE ON client_refunds
BEGIN SELECT RAISE(ABORT,'refund history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS refund_void_guard BEFORE INSERT ON client_refund_voids
BEGIN SELECT RAISE(ABORT,'admin required') WHERE NOT EXISTS (SELECT 1 FROM auth_identities WHERE id=NEW.actor_id AND role='admin' AND is_active=1); END;
CREATE TRIGGER IF NOT EXISTS refund_void_no_update BEFORE UPDATE ON client_refund_voids
BEGIN SELECT RAISE(ABORT,'refund void history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS refund_void_no_delete BEFORE DELETE ON client_refund_voids
BEGIN SELECT RAISE(ABORT,'refund void history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS refunded_payment_frozen BEFORE UPDATE OF request_id,expected_amount_minor,status,verified_at ON payments
WHEN EXISTS (SELECT 1 FROM client_refunds f WHERE f.payment_id=OLD.id AND NOT EXISTS (SELECT 1 FROM client_refund_voids v WHERE v.refund_id=f.id))
  AND (NEW.request_id IS NOT OLD.request_id OR NEW.expected_amount_minor IS NOT OLD.expected_amount_minor OR
    NEW.status IS NOT OLD.status OR NEW.verified_at IS NOT OLD.verified_at)
BEGIN SELECT RAISE(ABORT,'refunded payment is frozen'); END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0019_accounting_workflows');
