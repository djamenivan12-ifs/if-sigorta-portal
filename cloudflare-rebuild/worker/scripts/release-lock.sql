-- Only the isolated production target uses this control. It starts closed.
-- Re-applying this script never changes an existing release decision.
CREATE TABLE IF NOT EXISTS site_release (
  origin TEXT PRIMARY KEY NOT NULL CHECK(origin='https://ifsigorta.com'),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))
);
INSERT OR IGNORE INTO site_release(origin,enabled) VALUES ('https://ifsigorta.com',0);
