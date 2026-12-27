CREATE TABLE IF NOT EXISTS insurance_renewals (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','contacted','interested')),
  contacted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER IF NOT EXISTS request_create_renewal AFTER UPDATE OF status ON insurance_requests
WHEN NEW.status='policy_available' AND OLD.status<>'policy_available' AND NEW.source='direct'
BEGIN
  INSERT OR IGNORE INTO insurance_renewals(id,request_id,client_id) VALUES (lower(hex(randomblob(16))),NEW.id,NEW.client_id);
END;
INSERT OR IGNORE INTO insurance_renewals(id,request_id,client_id)
SELECT lower(hex(randomblob(16))),id,client_id FROM insurance_requests WHERE status='policy_available' AND source='direct';
CREATE TABLE IF NOT EXISTS notification_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  template TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts>=0),
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  lease_token TEXT,
  leased_at INTEGER,
  provider_id TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS outbox_pending ON notification_outbox(status,available_at);
CREATE TABLE IF NOT EXISTS notification_delivery_events (
  provider_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent','delivered','read','failed')),
  event_time INTEGER NOT NULL,
  PRIMARY KEY(provider_id,status,event_time)
);
CREATE TRIGGER IF NOT EXISTS request_notification_event AFTER UPDATE OF status ON insurance_requests
WHEN NEW.status<>OLD.status AND NEW.status IN ('payment_review','policy_available')
BEGIN
  INSERT OR IGNORE INTO notification_outbox(id,event_key,request_id,template)
  VALUES(lower(hex(randomblob(16))),NEW.id||':'||NEW.status||':'||NEW.updated_at,NEW.id,
    CASE WHEN NEW.status='payment_review' THEN 'payment_admin'
      WHEN NEW.source='partner' THEN 'partner_policy_available' ELSE 'policy_available' END);
END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0023_renewals_notifications');
