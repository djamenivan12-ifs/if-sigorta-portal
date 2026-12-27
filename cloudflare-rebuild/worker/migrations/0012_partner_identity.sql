-- Partner ownership is resolved from the verified identity on every request.
CREATE TABLE IF NOT EXISTS partners (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) BETWEEN 1 AND 128),
  code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
  company_name TEXT NOT NULL CHECK (length(trim(company_name)) > 0),
  manager_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE CHECK (length(trim(email)) > 0),
  whatsapp_country_code TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  auth_user_id TEXT UNIQUE REFERENCES auth_identities(id) ON DELETE SET NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  preferred_language TEXT NOT NULL DEFAULT 'fr' CHECK (preferred_language IN ('fr', 'en', 'tr')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TRIGGER IF NOT EXISTS partner_revoke_on_change
AFTER UPDATE OF auth_user_id, is_active ON partners
WHEN OLD.auth_user_id IS NOT NEW.auth_user_id OR (OLD.is_active = 1 AND NEW.is_active = 0)
BEGIN
  UPDATE auth_sessions SET revoked_at = max(issued_at, unixepoch())
  WHERE user_id IN (OLD.auth_user_id, NEW.auth_user_id) AND revoked_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS partner_revoke_on_delete
AFTER DELETE ON partners
BEGIN
  UPDATE auth_sessions SET revoked_at = max(issued_at, unixepoch())
  WHERE user_id = OLD.auth_user_id AND revoked_at IS NULL;
END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0012_partner_identity');
