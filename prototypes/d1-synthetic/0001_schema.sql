-- Synthetic D1/SQLite prototype only. Never apply to production.
-- This schema is intentionally independent from the live IF Sigorta schema.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS synthetic_requests (
  request_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('awaiting_payment', 'payment_confirmed')),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS synthetic_operation_ledger (
  operation_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES synthetic_requests(request_id) ON DELETE RESTRICT,
  operation_type TEXT NOT NULL CHECK (operation_type = 'confirm_payment'),
  actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'agent', 'partner')),
  payload_hash TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome = 'payment_confirmed'),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS synthetic_request_events (
  event_id INTEGER PRIMARY KEY,
  operation_id TEXT NOT NULL UNIQUE REFERENCES synthetic_operation_ledger(operation_id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL REFERENCES synthetic_requests(request_id) ON DELETE RESTRICT,
  from_status TEXT NOT NULL CHECK (from_status = 'awaiting_payment'),
  to_status TEXT NOT NULL CHECK (to_status = 'payment_confirmed'),
  actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'agent', 'partner')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS synthetic_request_events_request_idx
  ON synthetic_request_events(request_id, event_id);
