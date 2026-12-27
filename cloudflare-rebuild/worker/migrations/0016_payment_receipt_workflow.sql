-- Receipt objects are staged before R2 upload and adopted only after validation.
CREATE TABLE IF NOT EXISTS payment_receipt_objects (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  storage_key TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL CHECK (length(sha256)=64),
  original_file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg','image/png')),
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  state TEXT NOT NULL DEFAULT 'staged' CHECK (state IN ('staged','adopted')),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payment_receipt_current (
  payment_id TEXT PRIMARY KEY NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  receipt_object_id TEXT NOT NULL UNIQUE REFERENCES payment_receipt_objects(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS receipt_objects_expiry ON payment_receipt_objects(state,expires_at);
CREATE TRIGGER IF NOT EXISTS receipt_adoption_guard BEFORE UPDATE OF state ON payment_receipt_objects
WHEN OLD.state<>'staged' OR NEW.state<>'adopted' OR NOT EXISTS (
  SELECT 1 FROM insurance_requests r WHERE r.id=NEW.request_id AND
  ((r.status='waiting_payment' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.request_id=r.id)) OR
   (r.status='payment_rejected' AND EXISTS (SELECT 1 FROM payments p WHERE p.request_id=r.id AND p.status='rejected')))
)
BEGIN SELECT RAISE(ABORT,'payment state changed'); END;
CREATE TRIGGER IF NOT EXISTS receipt_adoption_apply AFTER UPDATE OF state ON payment_receipt_objects
WHEN NEW.state='adopted'
BEGIN
  INSERT INTO payments(id,request_id,payment_method,expected_amount_minor,status,submitted_at)
  SELECT lower(hex(randomblob(16))),r.id,'bank_transfer',r.calculated_price_minor,'submitted',
    strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM insurance_requests r
  WHERE r.id=NEW.request_id AND r.status='waiting_payment';
  UPDATE payments SET status='submitted',submitted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    verified_at=NULL,verified_by=NULL,rejection_reason=NULL
  WHERE request_id=NEW.request_id AND status='rejected';
  INSERT INTO payment_receipt_current(payment_id,receipt_object_id)
  SELECT id,NEW.id FROM payments WHERE request_id=NEW.request_id
  ON CONFLICT(payment_id) DO UPDATE SET receipt_object_id=excluded.receipt_object_id;
  UPDATE insurance_requests SET status='payment_review',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.request_id;
  INSERT INTO request_activity(id,request_id,action) VALUES (lower(hex(randomblob(16))),NEW.request_id,'payment_submitted');
END;
CREATE TABLE IF NOT EXISTS payment_decision_operations (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  submitted_at TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('confirm_payment','reject_payment')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((action='confirm_payment' AND reason='') OR (action='reject_payment' AND length(trim(reason)) BETWEEN 1 AND 4000))
);
CREATE TRIGGER IF NOT EXISTS payment_decision_guard BEFORE INSERT ON payment_decision_operations
BEGIN
  SELECT RAISE(ABORT,'decision not authorized') WHERE NOT EXISTS (
    SELECT 1 FROM auth_identities a JOIN insurance_requests r ON r.id=NEW.request_id
    WHERE a.id=NEW.actor_id AND a.is_active=1 AND (a.role='admin' OR (a.role='agent' AND r.assigned_agent_id=a.id))
  );
  SELECT RAISE(ABORT,'payment state changed') WHERE NOT EXISTS (
    SELECT 1 FROM payments p JOIN insurance_requests r ON r.id=p.request_id
    WHERE p.id=NEW.payment_id AND p.request_id=NEW.request_id AND p.status='submitted'
      AND p.submitted_at=NEW.submitted_at AND r.status='payment_review'
  );
END;
CREATE TRIGGER IF NOT EXISTS payment_decision_apply AFTER INSERT ON payment_decision_operations
BEGIN
  UPDATE payments SET status=CASE NEW.action WHEN 'confirm_payment' THEN 'confirmed' ELSE 'rejected' END,
    verified_at=NEW.created_at,verified_by=NEW.actor_id,rejection_reason=CASE NEW.action WHEN 'reject_payment' THEN NEW.reason ELSE NULL END
  WHERE id=NEW.payment_id;
  UPDATE insurance_requests SET status=CASE NEW.action WHEN 'confirm_payment' THEN 'payment_confirmed' ELSE 'payment_rejected' END,
    updated_at=NEW.created_at WHERE id=NEW.request_id;
  INSERT INTO request_activity(id,request_id,actor_id,action) VALUES (lower(hex(randomblob(16))),NEW.request_id,NEW.actor_id,NEW.action);
END;
CREATE TRIGGER IF NOT EXISTS payment_decision_no_update BEFORE UPDATE ON payment_decision_operations
BEGIN SELECT RAISE(ABORT,'payment decisions are immutable'); END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0016_payment_receipt_workflow');
