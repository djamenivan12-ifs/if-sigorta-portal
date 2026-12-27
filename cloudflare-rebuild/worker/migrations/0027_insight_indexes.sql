CREATE INDEX IF NOT EXISTS insurance_requests_agent_created ON insurance_requests(assigned_agent_id,created_at DESC);
CREATE INDEX IF NOT EXISTS insurance_requests_status_created ON insurance_requests(status,created_at DESC);
CREATE INDEX IF NOT EXISTS clients_name_lookup ON clients(last_name,first_name,id);
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0027_insight_indexes');
