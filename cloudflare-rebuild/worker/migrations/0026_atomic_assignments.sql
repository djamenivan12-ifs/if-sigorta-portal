CREATE TABLE IF NOT EXISTS request_assignment_operations (
  id TEXT PRIMARY KEY NOT NULL,
  -- Preserve identifiers in the audit even when a synthetic test is removed.
  request_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  previous_id TEXT,
  target_id TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('claim','assign')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS request_assignment_history ON request_assignment_operations(request_id,created_at);
CREATE TRIGGER IF NOT EXISTS assignment_guard BEFORE INSERT ON request_assignment_operations
BEGIN
  SELECT RAISE(ABORT,'assignment changed') WHERE NOT EXISTS (
    SELECT 1 FROM insurance_requests r JOIN auth_identities a ON a.id=NEW.actor_id
    WHERE r.id=NEW.request_id AND r.assigned_agent_id IS NEW.previous_id AND a.is_active=1
      AND ((NEW.kind='assign' AND a.role='admin') OR
        (NEW.kind='claim' AND a.role IN ('admin','agent') AND NEW.target_id=a.id
         AND (r.assigned_agent_id IS NULL OR r.assigned_agent_id=a.id)
         AND r.status IN ('waiting_payment','payment_review','payment_confirmed','policy_preparation')))
  );
  SELECT RAISE(ABORT,'invalid assignee') WHERE NEW.target_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM auth_identities WHERE id=NEW.target_id AND is_active=1 AND role IN ('admin','agent')
  );
END;
CREATE TRIGGER IF NOT EXISTS assignment_apply AFTER INSERT ON request_assignment_operations
BEGIN
  UPDATE insurance_requests SET assigned_agent_id=NEW.target_id,
    assigned_at=CASE WHEN NEW.target_id IS NULL THEN NULL ELSE NEW.created_at END,updated_at=NEW.created_at WHERE id=NEW.request_id;
  INSERT INTO request_activity(id,request_id,actor_id,action)
    VALUES(lower(hex(randomblob(16))),NEW.request_id,NEW.actor_id,CASE NEW.kind WHEN 'claim' THEN 'request_claimed' ELSE 'request_assigned' END);
END;
CREATE TRIGGER IF NOT EXISTS assignment_no_update BEFORE UPDATE ON request_assignment_operations
BEGIN SELECT RAISE(ABORT,'assignment history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS assignment_no_delete BEFORE DELETE ON request_assignment_operations
BEGIN SELECT RAISE(ABORT,'assignment history is immutable'); END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0026_atomic_assignments');
