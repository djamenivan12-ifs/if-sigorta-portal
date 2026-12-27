-- One verified directory per district. Existing normalized catalogues keep
-- working. Referenced rows still use the original foreign keys and guards.
CREATE TABLE IF NOT EXISTS district_catalog (
  district_id INTEGER PRIMARY KEY REFERENCES districts(id) ON DELETE RESTRICT,
  entries TEXT NOT NULL CHECK (json_valid(entries) AND json_type(entries)='array'),
  entry_count INTEGER NOT NULL CHECK (entry_count=json_array_length(entries) AND entry_count>=0)
);
CREATE VIEW IF NOT EXISTS neighborhoods_catalog AS
  SELECT n.id, n.external_id, n.district_id, n.name
    FROM neighborhoods n
    WHERE NOT EXISTS (SELECT 1 FROM district_catalog d WHERE d.district_id=n.district_id)
  UNION ALL
  SELECT json_extract(j.value,'$[0]') AS id, json_extract(j.value,'$[1]') AS external_id,
         d.district_id, json_extract(j.value,'$[2]') AS name
    FROM district_catalog d, json_each(d.entries) j;
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0028_district_catalog');
