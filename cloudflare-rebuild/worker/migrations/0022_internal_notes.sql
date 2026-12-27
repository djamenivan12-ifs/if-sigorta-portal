CREATE TABLE IF NOT EXISTS internal_notes (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  client_id TEXT REFERENCES clients(id) ON DELETE RESTRICT,
  author_id TEXT NOT NULL REFERENCES auth_identities(id) ON DELETE RESTRICT,
  content TEXT NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 3000),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version>0),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((request_id IS NULL) <> (client_id IS NULL))
);
CREATE INDEX IF NOT EXISTS notes_request ON internal_notes(request_id,created_at);
CREATE INDEX IF NOT EXISTS notes_client ON internal_notes(client_id,created_at);
CREATE TABLE IF NOT EXISTS internal_note_revisions (
  note_id TEXT NOT NULL REFERENCES internal_notes(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  deleted INTEGER NOT NULL,
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(note_id,version)
);
CREATE TRIGGER IF NOT EXISTS note_revision BEFORE UPDATE ON internal_notes
BEGIN
  SELECT RAISE(ABORT,'invalid note revision') WHERE NEW.version<>OLD.version+1 OR NEW.author_id IS NOT OLD.author_id
    OR NEW.request_id IS NOT OLD.request_id OR NEW.client_id IS NOT OLD.client_id OR OLD.deleted=1;
  INSERT INTO internal_note_revisions(note_id,version,content,deleted) VALUES (OLD.id,OLD.version,OLD.content,OLD.deleted);
END;
CREATE TRIGGER IF NOT EXISTS note_no_delete BEFORE DELETE ON internal_notes
BEGIN SELECT RAISE(ABORT,'use note deletion'); END;
CREATE TRIGGER IF NOT EXISTS note_revision_no_update BEFORE UPDATE ON internal_note_revisions
BEGIN SELECT RAISE(ABORT,'note history is immutable'); END;
CREATE TRIGGER IF NOT EXISTS note_revision_no_delete BEFORE DELETE ON internal_note_revisions
BEGIN SELECT RAISE(ABORT,'note history is immutable'); END;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0022_internal_notes');
