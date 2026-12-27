CREATE TABLE IF NOT EXISTS policy_upload_objects (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  storage_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('staged','adopted')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS policy_upload_expiry ON policy_upload_objects(state,expires_at);
CREATE TABLE IF NOT EXISTS policy_workflow_operations (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER IF NOT EXISTS policy_operation_scope BEFORE INSERT ON policy_workflow_operations
BEGIN
  SELECT RAISE(ABORT,'policy state or actor changed') WHERE NOT EXISTS (
    SELECT 1 FROM insurance_requests r JOIN auth_identities a ON a.id=NEW.actor_id
    WHERE r.id=NEW.request_id AND r.status IN ('policy_preparation','policy_available') AND a.is_active=1
      AND (a.role='admin' OR (a.role='agent' AND r.assigned_agent_id=a.id))
  );
END;
CREATE TRIGGER IF NOT EXISTS policy_operation_no_update BEFORE UPDATE ON policy_workflow_operations
BEGIN SELECT RAISE(ABORT,'policy operations are immutable'); END;
CREATE TRIGGER IF NOT EXISTS request_cost_snapshot_frozen
BEFORE UPDATE OF insurance_company_id,insurance_cost_rate_id,actual_insurance_cost_minor ON insurance_requests
WHEN OLD.actual_insurance_cost_minor IS NOT NULL AND
  (NEW.insurance_company_id IS NOT OLD.insurance_company_id OR NEW.insurance_cost_rate_id IS NOT OLD.insurance_cost_rate_id
   OR NEW.actual_insurance_cost_minor IS NOT OLD.actual_insurance_cost_minor)
BEGIN SELECT RAISE(ABORT,'insurance cost snapshot is frozen'); END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0018_policy_workflow');
