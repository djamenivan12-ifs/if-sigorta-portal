-- Historical data is loaded separately. Read-only history is never a source of delivery jobs.
CREATE TABLE IF NOT EXISTS imported_activity (
  id TEXT PRIMARY KEY NOT NULL, request_id TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL,
  description TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS imported_activity_request ON imported_activity(request_id,created_at);
CREATE TABLE IF NOT EXISTS imported_notifications (
  id TEXT PRIMARY KEY NOT NULL, request_id TEXT NOT NULL, template TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status='sent'), attempts INTEGER NOT NULL,
  created_at TEXT NOT NULL, sent_at TEXT, delivery_status TEXT, delivery_updated_at TEXT
);
CREATE INDEX IF NOT EXISTS imported_notifications_request ON imported_notifications(request_id,created_at);
-- No storage paths or download links before the file itself is available.
CREATE TABLE IF NOT EXISTS imported_archive_index (
  id TEXT PRIMARY KEY NOT NULL, request_code TEXT NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64),
  has_financial INTEGER NOT NULL CHECK(has_financial IN (0,1)), archived_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS insurance_nationality_rates (
  id TEXT PRIMARY KEY NOT NULL, insurance_company_id TEXT NOT NULL REFERENCES insurance_companies(id),
  nationality TEXT NOT NULL, min_age INTEGER NOT NULL, max_age INTEGER NOT NULL CHECK(max_age>=min_age),
  one_year_cost_minor INTEGER NOT NULL CHECK(one_year_cost_minor>=0),
  two_year_cost_minor INTEGER NOT NULL CHECK(two_year_cost_minor>=0),
  one_year_price_minor INTEGER NOT NULL CHECK(one_year_price_minor>=0),
  two_year_price_minor INTEGER NOT NULL CHECK(two_year_price_minor>=0),
  effective_from TEXT NOT NULL, UNIQUE(insurance_company_id,nationality,min_age,max_age,effective_from)
);
CREATE TABLE IF NOT EXISTS accounting_capture_metadata (
  id INTEGER PRIMARY KEY CHECK(id=1), started_at TEXT NOT NULL
);
-- Imported events have negative IDs preserving their original ordering. Archived requests
-- may be absent from the current table. No identity or uploaded content in new snapshots.
CREATE TABLE IF NOT EXISTS insurer_request_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL,
  captured_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  event_type TEXT NOT NULL CHECK(event_type IN ('baseline','change','delete')),
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_extract(snapshot,'$.id') IS request_id)
);
CREATE INDEX IF NOT EXISTS accounting_event_lookup ON insurer_request_events(request_id,captured_at DESC,id DESC);
CREATE TRIGGER IF NOT EXISTS insurer_capture_insert AFTER INSERT ON insurance_requests
BEGIN
  INSERT INTO insurer_request_events(request_id,event_type,snapshot)
  VALUES(NEW.id,'change',json_object(
    'id',NEW.id,'request_code',NEW.request_code,'partner_id',NEW.partner_id,
    'insurance_company_id',NEW.insurance_company_id,'calculated_age',NEW.calculated_age,
    'insurance_duration_years',NEW.insurance_duration_years,'actual_insurance_cost',NEW.actual_insurance_cost_minor/100.0,
    'insurance_company_selected_at',NEW.insurance_company_selected_at,'status',NEW.status));
END;
CREATE TRIGGER IF NOT EXISTS insurer_capture_update AFTER UPDATE ON insurance_requests
WHEN OLD.request_code IS NOT NEW.request_code
  OR OLD.partner_id IS NOT NEW.partner_id
  OR OLD.insurance_company_id IS NOT NEW.insurance_company_id
  OR OLD.calculated_age IS NOT NEW.calculated_age
  OR OLD.insurance_duration_years IS NOT NEW.insurance_duration_years
  OR OLD.actual_insurance_cost_minor IS NOT NEW.actual_insurance_cost_minor
  OR OLD.insurance_company_selected_at IS NOT NEW.insurance_company_selected_at
  OR OLD.status IS NOT NEW.status
BEGIN
  INSERT INTO insurer_request_events(request_id,event_type,snapshot)
  VALUES(NEW.id,'change',json_object(
    'id',NEW.id,'request_code',NEW.request_code,'partner_id',NEW.partner_id,
    'insurance_company_id',NEW.insurance_company_id,'calculated_age',NEW.calculated_age,
    'insurance_duration_years',NEW.insurance_duration_years,'actual_insurance_cost',NEW.actual_insurance_cost_minor/100.0,
    'insurance_company_selected_at',NEW.insurance_company_selected_at,'status',NEW.status));
END;
CREATE TRIGGER IF NOT EXISTS insurer_capture_delete AFTER DELETE ON insurance_requests
BEGIN
  INSERT INTO insurer_request_events(request_id,event_type,snapshot)
  VALUES(OLD.id,'delete',json_object(
    'id',OLD.id,'request_code',OLD.request_code,'partner_id',OLD.partner_id,
    'insurance_company_id',OLD.insurance_company_id,'calculated_age',OLD.calculated_age,
    'insurance_duration_years',OLD.insurance_duration_years,'actual_insurance_cost',OLD.actual_insurance_cost_minor/100.0,
    'insurance_company_selected_at',OLD.insurance_company_selected_at,'status',OLD.status));
END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0029_portal_history');
