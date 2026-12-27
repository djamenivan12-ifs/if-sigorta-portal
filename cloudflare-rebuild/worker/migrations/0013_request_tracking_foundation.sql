-- Request, payment and policy fields needed by the public tracking read.
-- Amounts use integer minor units. No production records are included.
CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY NOT NULL,
  last_name TEXT NOT NULL,
  first_name TEXT NOT NULL,
  father_name TEXT NOT NULL,
  birth_date TEXT NOT NULL CHECK (date(birth_date) IS NOT NULL AND date(birth_date) = birth_date),
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female')),
  nationality TEXT NOT NULL,
  whatsapp_country_code TEXT NOT NULL CHECK (length(whatsapp_country_code) BETWEEN 1 AND 5 AND whatsapp_country_code NOT GLOB '*[^0-9]*'),
  whatsapp_number TEXT NOT NULL CHECK (length(whatsapp_number) BETWEEN 4 AND 20 AND whatsapp_number NOT GLOB '*[^0-9]*'),
  province_id INTEGER REFERENCES provinces(id),
  district_id INTEGER REFERENCES districts(id),
  neighborhood_id INTEGER REFERENCES neighborhoods(id),
  street TEXT NOT NULL,
  building_number TEXT NOT NULL,
  apartment_number TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS insurance_requests (
  id TEXT PRIMARY KEY NOT NULL,
  request_code TEXT NOT NULL UNIQUE CHECK (request_code = upper(trim(request_code)) AND length(request_code) BETWEEN 1 AND 64),
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  kimlik_number TEXT,
  kimlik_expiration_date TEXT,
  passport_number TEXT NOT NULL,
  insurance_duration_years INTEGER NOT NULL CHECK (insurance_duration_years IN (1, 2)),
  calculated_age INTEGER NOT NULL CHECK (calculated_age >= 0),
  calculated_price_minor INTEGER NOT NULL CHECK (typeof(calculated_price_minor) = 'integer' AND calculated_price_minor >= 0),
  status TEXT NOT NULL CHECK (status IN ('draft','waiting_payment','payment_review','payment_confirmed','policy_preparation','policy_available','payment_rejected','cancelled')),
  has_kimlik INTEGER NOT NULL CHECK (has_kimlik IN (0, 1)),
  insurance_start_date TEXT,
  whatsapp_notified_at TEXT,
  assigned_agent_id TEXT REFERENCES auth_identities(id),
  assigned_at TEXT,
  policy_start_date TEXT,
  policy_end_date TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'fr' CHECK (preferred_language IN ('fr','en','tr')),
  source TEXT NOT NULL CHECK (source IN ('direct','partner')),
  partner_id TEXT REFERENCES partners(id) ON DELETE RESTRICT,
  insurance_company_id TEXT REFERENCES insurance_companies(id),
  actual_insurance_cost_minor INTEGER CHECK (actual_insurance_cost_minor IS NULL OR actual_insurance_cost_minor >= 0),
  insurance_company_selected_at TEXT,
  insurance_company_selected_by TEXT REFERENCES auth_identities(id),
  insurance_cost_rate_id TEXT REFERENCES insurance_cost_rates(id),
  quote_nationality TEXT,
  nationality_rate_id TEXT,
  client_snapshot TEXT CHECK (client_snapshot IS NULL OR json_valid(client_snapshot)),
  submission_fingerprint TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((source = 'direct' AND partner_id IS NULL) OR (source = 'partner' AND partner_id IS NOT NULL)),
  CHECK (policy_start_date IS NULL OR policy_end_date IS NULL OR policy_end_date >= policy_start_date)
);
CREATE INDEX IF NOT EXISTS insurance_requests_client_idx ON insurance_requests(client_id);
CREATE INDEX IF NOT EXISTS insurance_requests_partner_idx ON insurance_requests(partner_id, created_at DESC);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bank_transfer','card')),
  expected_amount_minor INTEGER NOT NULL CHECK (typeof(expected_amount_minor) = 'integer' AND expected_amount_minor >= 0),
  status TEXT NOT NULL CHECK (status IN ('waiting','submitted','confirmed','rejected')),
  submitted_at TEXT,
  verified_at TEXT,
  verified_by TEXT REFERENCES auth_identities(id),
  rejection_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS insurance_policies (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL REFERENCES insurance_requests(id) ON DELETE RESTRICT,
  policy_year INTEGER NOT NULL CHECK (policy_year IN (1, 2)),
  policy_number TEXT,
  issue_date TEXT,
  expiration_date TEXT,
  storage_path TEXT NOT NULL,
  uploaded_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(request_id, policy_year),
  CHECK (issue_date IS NULL OR expiration_date IS NULL OR expiration_date >= issue_date)
);
INSERT OR IGNORE INTO schema_migrations(id) VALUES ('0013_request_tracking_foundation');
