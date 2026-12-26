# D1 schema mapping manifest — generated from production metadata (2026-12-27)

## Purpose and safety

This is a review manifest, **not executable D1 SQL**. It was generated from `PRODUCTION-PUBLIC-SCHEMA-COLUMNS-2026-12-26.md`, which contains production catalog metadata only. It does not include business-row values and does not change production, Supabase, D1, R2 or DNS.

Tables parsed: **44**. Columns parsed: **345**. Each table's row count is approximate metadata, not a consistent snapshot. All 44 tables were reported with RLS enabled.

## PostgreSQL-to-D1 type mapping policy

| PostgreSQL type | Candidate D1 representation | Required review |
|---|---|---|
| `uuid` | `TEXT` | Preserve canonical UUIDs and existing IDs. |
| `text` | `TEXT` | Preserve case/normalization semantics at service boundary. |
| `date` | `TEXT` | Use strict ISO `YYYY-MM-DD` validation. |
| `timestamp with time zone` | `TEXT` | Store UTC ISO timestamps; preserve original instant and use explicit Istanbul timezone for schedules. |
| `boolean` | `INTEGER` | Add `CHECK (column IN (0,1))`; confirm application binding convention. |
| `integer`, `bigint` | `INTEGER` | Check ID preservation and integer bounds. |
| `numeric` | `TEXT` decimal or integer minor units | Choose one representation per domain; exact money arithmetic is mandatory. |
| `jsonb` | `TEXT` JSON | Validate shape in Worker and use JSON checks only where supported. |
| PostgreSQL range/GiST exclusions | No direct equivalent | Implement overlap validation transactionally and test concurrent edits. |
| PostgreSQL triggers/RLS | No automatic equivalent | Replace with explicit trusted Worker authorization, validation, and same-transaction audit writes. |

Do not turn this mapping into DDL until defaults, unique constraints, delete/update actions, indexes, triggers and migration-ledger differences are reconciled.

## Table and column inventory


### `public.provinces`

- Reported rows: 81
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `external_id` | `integer` | yes | — | — | INTEGER (verify 64-bit bounds) |
| `name` | `text` | no | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.districts`

- Reported rows: 973
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `external_id` | `integer` | yes | — | — | INTEGER (verify 64-bit bounds) |
| `province_id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `name` | `text` | no | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.neighborhoods`

- Reported rows: 32068
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `external_id` | `integer` | yes | — | — | INTEGER (verify 64-bit bounds) |
| `district_id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `name` | `text` | no | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.clients`

- Reported rows: 175
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `last_name` | `text` | no | — | — | TEXT |
| `first_name` | `text` | no | — | — | TEXT |
| `father_name` | `text` | no | — | — | TEXT |
| `birth_date` | `date` | no | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `gender` | `text` | no | — | gender = ANY (ARRAY['male'::text, 'female'::text]) | TEXT |
| `nationality` | `text` | no | — | — | TEXT |
| `whatsapp_country_code` | `text` | no | — | — | TEXT |
| `whatsapp_number` | `text` | no | — | — | TEXT |
| `province_id` | `bigint` | yes | — | — | INTEGER (verify 64-bit bounds) |
| `district_id` | `bigint` | yes | — | — | INTEGER (verify 64-bit bounds) |
| `neighborhood_id` | `bigint` | yes | — | — | INTEGER (verify 64-bit bounds) |
| `street` | `text` | no | — | — | TEXT |
| `building_number` | `text` | no | — | — | TEXT |
| `apartment_number` | `text` | yes | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_requests`

- Reported rows: 156
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `request_code` | `text` | no | — | — | TEXT |
| `client_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `kimlik_number` | `text` | yes | — | — | TEXT |
| `kimlik_expiration_date` | `date` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `passport_number` | `text` | no | — | — | TEXT |
| `insurance_duration_years` | `integer` | no | — | insurance_duration_years = ANY (ARRAY[1, 2]) | INTEGER (verify 64-bit bounds) |
| `calculated_age` | `integer` | no | — | calculated_age IS NULL OR calculated_age >= 0 | INTEGER (verify 64-bit bounds) |
| `calculated_price` | `numeric` | no | — | calculated_price IS NULL OR calculated_price >= 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `status` | `text` | no | 'draft'::text | status = ANY (ARRAY['draft'::text, 'waiting_payment'::text, 'payment_review'::text, 'payment_confirmed'::text, 'policy_preparation'::text, 'policy_available'::text, 'payment_rejected'::text, 'cancelled'::text]) | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `has_kimlik` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `insurance_start_date` | `date` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `whatsapp_notified_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `assigned_agent_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `assigned_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `policy_start_date` | `date` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `policy_end_date` | `date` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `preferred_language` | `text` | no | 'fr'::text | preferred_language = ANY (ARRAY['fr'::text, 'en'::text, 'tr'::text]) | TEXT |
| `source` | `text` | no | 'direct'::text | source = ANY (ARRAY['direct'::text, 'partner'::text]) | TEXT |
| `partner_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `insurance_company_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `actual_insurance_cost` | `numeric` | yes | — | actual_insurance_cost IS NULL OR actual_insurance_cost >= 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `insurance_company_selected_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `insurance_company_selected_by` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `insurance_cost_rate_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `quote_nationality` | `text` | yes | — | — | TEXT |
| `nationality_rate_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `client_snapshot` | `jsonb` | yes | — | — | TEXT (validated JSON) |
| `submission_fingerprint` | `text` | yes | — | — | TEXT |

### `public.uploaded_documents`

- Reported rows: 712
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `document_type` | `text` | no | — | document_type = ANY (ARRAY['passport'::text, 'kimlik_front'::text, 'kimlik_back'::text, 'payment_receipt'::text, 'insurance_policy_year_1'::text, 'insurance_policy_year_2'::text]) | TEXT |
| `storage_path` | `text` | no | — | — | TEXT |
| `original_file_name` | `text` | no | — | — | TEXT |
| `mime_type` | `text` | no | — | — | TEXT |
| `file_size` | `bigint` | yes | — | — | INTEGER (verify 64-bit bounds) |
| `uploaded_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.payments`

- Reported rows: 155
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `payment_method` | `text` | no | — | payment_method = ANY (ARRAY['bank_transfer'::text, 'card'::text]) | TEXT |
| `expected_amount` | `numeric` | no | — | expected_amount IS NULL OR expected_amount >= 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `status` | `text` | no | 'waiting'::text | status = ANY (ARRAY['waiting'::text, 'submitted'::text, 'confirmed'::text, 'rejected'::text]) | TEXT |
| `submitted_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `verified_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `verified_by` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `rejection_reason` | `text` | yes | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_policies`

- Reported rows: 189
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `policy_number` | `text` | yes | — | — | TEXT |
| `issue_date` | `date` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `expiration_date` | `date` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `storage_path` | `text` | no | — | — | TEXT |
| `uploaded_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `policy_year` | `integer` | no | — | policy_year = ANY (ARRAY[1, 2]) | INTEGER (verify 64-bit bounds) |

### `public.insurance_prices`

- Reported rows: 8
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `minimum_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `maximum_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `duration_years` | `integer` | no | — | duration_years = ANY (ARRAY[1, 2]) | INTEGER (verify 64-bit bounds) |
| `price` | `numeric` | no | — | price >= 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.activity_logs`

- Reported rows: 1368
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `user_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `action` | `text` | no | — | — | TEXT |
| `description` | `text` | yes | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.request_notes`

- Reported rows: 0
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `user_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `content` | `text` | no | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.client_notes`

- Reported rows: 0
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `client_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `user_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `content` | `text` | no | — | — | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_renewals`

- Reported rows: 131
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `client_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `status` | `text` | no | 'pending'::text | status = ANY (ARRAY['pending'::text, 'contacted'::text, 'interested'::text, 'renewed'::text, 'declined'::text]) | TEXT |
| `reminder_30_sent_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `reminder_15_sent_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `reminder_7_sent_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `contacted_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `renewed_request_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.agent_profiles`

- Reported rows: 2
- RLS: enabled
- Primary key: `user_id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `user_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `full_name` | `text` | no | — | — | TEXT |
| `role` | `text` | no | — | role = ANY (ARRAY['agent'::text, 'admin'::text]) | TEXT |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_price_ranges`

- Reported rows: 8
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `minimum_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `maximum_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `one_year_price` | `numeric` | no | — | — | TEXT decimal or INTEGER minor units; never assume float-safe |
| `two_year_price` | `numeric` | no | — | — | TEXT decimal or INTEGER minor units; never assume float-safe |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.bank_settings`

- Reported rows: 1
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `beneficiary` | `text` | no | — | — | TEXT |
| `bank_name` | `text` | no | — | — | TEXT |
| `iban` | `text` | no | — | — | TEXT |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.contact_settings`

- Reported rows: 2
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `whatsapp_country_code` | `text` | no | '+90'::text | — | TEXT |
| `whatsapp_number` | `text` | no | — | — | TEXT |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.api_rate_limits`

- Reported rows: 1415
- RLS: enabled
- Primary key: `namespace`, `identifier_hash`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `namespace` | `text` | no | — | — | TEXT |
| `identifier_hash` | `text` | no | — | — | TEXT |
| `window_started_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `request_count` | `integer` | no | 0 | — | INTEGER (verify 64-bit bounds) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.partners`

- Reported rows: 7
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `code` | `text` | no | — | length(TRIM(BOTH FROM code)) > 0 | TEXT |
| `company_name` | `text` | no | — | length(TRIM(BOTH FROM company_name)) > 0 | TEXT |
| `manager_name` | `text` | no | — | — | TEXT |
| `email` | `text` | no | — | length(TRIM(BOTH FROM email)) > 0 | TEXT |
| `whatsapp_country_code` | `text` | no | — | — | TEXT |
| `whatsapp_number` | `text` | no | — | — | TEXT |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `auth_user_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `preferred_language` | `text` | no | 'fr'::text | preferred_language = ANY (ARRAY['fr'::text, 'en'::text, 'tr'::text]) | TEXT |

### `public.partner_price_ranges`

- Reported rows: 56
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `partner_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `minimum_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `maximum_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `one_year_price` | `numeric` | no | — | one_year_price >= 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `two_year_price` | `numeric` | no | — | two_year_price >= 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_companies`

- Reported rows: 2
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `name` | `text` | no | — | — | TEXT |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `business_code` | `text` | yes | — | — | TEXT |

### `public.insurance_cost_rates`

- Reported rows: 32
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `insurance_company_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `min_age` | `integer` | no | — | min_age >= 0 | INTEGER (verify 64-bit bounds) |
| `max_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `duration_years` | `integer` | no | — | duration_years = ANY (ARRAY[1, 2]) | INTEGER (verify 64-bit bounds) |
| `real_cost` | `numeric` | no | — | real_cost >= 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `effective_from` | `date` | no | CURRENT_DATE | — | TEXT (ISO-8601/date; normalize timezone) |
| `is_active` | `boolean` | no | true | — | INTEGER (0/1 CHECK) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_company_deposits`

- Reported rows: 58
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `insurance_company_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `amount` | `numeric` | no | — | amount > 0::numeric | TEXT decimal or INTEGER minor units; never assume float-safe |
| `deposit_date` | `date` | no | CURRENT_DATE | — | TEXT (ISO-8601/date; normalize timezone) |
| `payment_method` | `text` | yes | — | — | TEXT |
| `reference` | `text` | yes | — | — | TEXT |
| `note` | `text` | yes | — | — | TEXT |
| `created_by` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_cost_rate_history`

- Reported rows: 78
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `insurance_cost_rate_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `insurance_company_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `min_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `max_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `duration_years` | `integer` | no | — | duration_years = ANY (ARRAY[1, 2]) | INTEGER (verify 64-bit bounds) |
| `real_cost` | `numeric` | no | — | — | TEXT decimal or INTEGER minor units; never assume float-safe |
| `effective_from` | `date` | no | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `is_active` | `boolean` | no | — | — | INTEGER (0/1 CHECK) |
| `changed_by` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `changed_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.accounting_operations`

- Reported rows: 70
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `actor` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `action` | `text` | no | — | — | TEXT |
| `payload` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `result` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurance_company_withdrawals`

- Reported rows: 10
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `insurance_company_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `amount` | `numeric` | no | — | amount > 0::numeric AND amount <= 999999999.99 AND amount = round(amount, 2) | TEXT decimal or INTEGER minor units; never assume float-safe |
| `withdrawal_date` | `date` | no | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `reason` | `text` | no | — | length(btrim(reason)) >= 1 AND length(btrim(reason)) <= 1000 | TEXT |
| `reference` | `text` | yes | — | length(reference) <= 200 | TEXT |
| `created_by` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `cancelled_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `cancelled_by` | `uuid` | yes | — | — | TEXT (UUID canonical string) |

### `public.insurance_nationality_rates`

- Reported rows: 5
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `insurance_company_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `nationality` | `text` | no | — | nationality = 'CG'::text | TEXT |
| `min_age` | `integer` | no | — | min_age >= 0 | INTEGER (verify 64-bit bounds) |
| `max_age` | `integer` | no | — | — | INTEGER (verify 64-bit bounds) |
| `one_year_cost` | `numeric` | no | — | one_year_cost >= 0::numeric AND one_year_cost = round(one_year_cost, 2) | TEXT decimal or INTEGER minor units; never assume float-safe |
| `two_year_cost` | `numeric` | no | — | two_year_cost >= 0::numeric AND two_year_cost = round(two_year_cost, 2) | TEXT decimal or INTEGER minor units; never assume float-safe |
| `one_year_price` | `numeric` | no | — | one_year_price > 0::numeric AND one_year_price = round(one_year_price, 2) | TEXT decimal or INTEGER minor units; never assume float-safe |
| `two_year_price` | `numeric` | no | — | two_year_price > 0::numeric AND two_year_price = round(two_year_price, 2) | TEXT decimal or INTEGER minor units; never assume float-safe |
| `effective_from` | `date` | no | — | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.insurer_request_events`

- Reported rows: 841
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `captured_at` | `timestamp with time zone` | no | clock_timestamp() | — | TEXT (ISO-8601/date; normalize timezone) |
| `event_type` | `text` | no | — | event_type = ANY (ARRAY['baseline'::text, 'change'::text, 'delete'::text]) | TEXT |
| `snapshot` | `jsonb` | no | — | — | TEXT (validated JSON) |

### `public.accounting_capture_metadata`

- Reported rows: 1
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `boolean` | no | true | id | INTEGER (0/1 CHECK) |
| `started_at` | `timestamp with time zone` | no | clock_timestamp() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.payment_decision_operations`

- Reported rows: 147
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `actor` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `payment_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `payload` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `result` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.workflow_operations`

- Reported rows: 298
- RLS: enabled
- Primary key: `request_id`, `operation_key`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `operation_key` | `text` | no | — | — | TEXT |
| `actor_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `payload` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `result` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.notification_outbox`

- Reported rows: 297
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `event_key` | `text` | no | — | — | TEXT |
| `request_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `template` | `text` | no | — | — | TEXT |
| `payload` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `status` | `text` | no | 'pending'::text | status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text]) | TEXT |
| `attempts` | `integer` | no | 0 | — | INTEGER (verify 64-bit bounds) |
| `available_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `lease_token` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `leased_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `last_error` | `text` | yes | — | — | TEXT |
| `sent_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `provider_message_id` | `text` | yes | — | — | TEXT |
| `delivery_status` | `text` | yes | — | delivery_status = ANY (ARRAY['accepted'::text, 'sent'::text, 'delivered'::text, 'read'::text, 'failed'::text, 'delivery_delayed'::text, 'bounced'::text, 'complained'::text, 'suppressed'::text]) | TEXT |
| `delivery_updated_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `delivery_error` | `text` | yes | — | — | TEXT |

### `public.partner_submission_operations`

- Reported rows: 22
- RLS: enabled
- Primary key: `partner_id`, `submission_id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `partner_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `submission_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `actor_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `payload` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `result` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.partner_request_drafts`

- Reported rows: 3
- RLS: enabled
- Primary key: `partner_id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `partner_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `payload` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `version` | `bigint` | no | 1 | — | INTEGER (verify 64-bit bounds) |
| `updated_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `expires_at` | `timestamp with time zone` | no | (now() + '7 days'::interval) | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.bank_settings_history`

- Reported rows: 0
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `actor_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `snapshot` | `jsonb` | no | — | — | TEXT (validated JSON) |
| `changed_at` | `timestamp with time zone` | no | clock_timestamp() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.document_preparations`

- Reported rows: 1337
- RLS: enabled
- Primary key: `storage_path`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `storage_path` | `text` | no | — | — | TEXT |
| `source_path` | `text` | yes | — | — | TEXT |
| `request_id` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `state` | `text` | no | 'prepared'::text | state = ANY (ARRAY['prepared'::text, 'adopted'::text, 'deleting'::text, 'deleted'::text]) | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `expires_at` | `timestamp with time zone` | no | (now() + '24:00:00'::interval) | — | TEXT (ISO-8601/date; normalize timezone) |
| `leased_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.client_refunds`

- Reported rows: 0
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `payment_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `amount` | `numeric` | no | — | amount > 0::numeric AND amount <= 999999999.99 | TEXT decimal or INTEGER minor units; never assume float-safe |
| `refund_date` | `date` | no | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `payment_method` | `text` | no | — | payment_method = ANY (ARRAY['bank_transfer'::text, 'cash'::text, 'card'::text, 'other'::text]) | TEXT |
| `reason` | `text` | no | — | length(btrim(reason)) >= 1 AND length(btrim(reason)) <= 1000 | TEXT |
| `reference` | `text` | no | — | length(btrim(reference)) >= 1 AND length(btrim(reference)) <= 200 | TEXT |
| `proof_path` | `text` | yes | — | — | TEXT |
| `created_by` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `voided_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `voided_by` | `uuid` | yes | — | — | TEXT (UUID canonical string) |
| `void_reason` | `text` | yes | — | — | TEXT |

### `public.payment_reminders`

- Reported rows: 0
- RLS: enabled
- Primary key: `request_id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `token` | `uuid` | no | gen_random_uuid() | — | TEXT (UUID canonical string) |
| `status` | `text` | no | 'processing'::text | status = ANY (ARRAY['processing'::text, 'sent'::text, 'skipped'::text, 'failed'::text]) | TEXT |
| `created_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |
| `finished_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `provider_message_id` | `text` | yes | — | — | TEXT |

### `public.cancelled_request_archives`

- Reported rows: 30
- RLS: enabled
- Primary key: `id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `request_code` | `text` | no | — | — | TEXT |
| `storage_path` | `text` | no | — | — | TEXT |
| `sha256` | `text` | no | — | sha256 ~ '^[a-f0-9]{64}$'::text | TEXT |
| `has_financial` | `boolean` | no | — | — | INTEGER (0/1 CHECK) |
| `archived_at` | `timestamp with time zone` | no | clock_timestamp() | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.cancelled_archive_files`

- Reported rows: 73
- RLS: enabled
- Primary key: `archive_id`, `bucket_id`, `storage_path`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `archive_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `bucket_id` | `text` | no | — | — | TEXT |
| `storage_path` | `text` | no | — | — | TEXT |

### `public.cancelled_archive_queue`

- Reported rows: 1
- RLS: enabled
- Primary key: `request_id`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `queued_at` | `timestamp with time zone` | no | clock_timestamp() | — | TEXT (ISO-8601/date; normalize timezone) |
| `leased_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `attempts` | `integer` | no | 0 | — | INTEGER (verify 64-bit bounds) |
| `last_error` | `text` | yes | — | — | TEXT |

### `public.cancelled_archive_tokens`

- Reported rows: 1
- RLS: enabled
- Primary key: `token_hash`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `token_hash` | `text` | no | — | — | TEXT |
| `expires_at` | `timestamp with time zone` | no | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `used_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |

### `public.if_document_copy_cleanup_tokens`

- Reported rows: 610
- RLS: enabled
- Primary key: `token_hash`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `token_hash` | `text` | no | — | — | TEXT |
| `expires_at` | `timestamp with time zone` | no | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `used_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `finished_at` | `timestamp with time zone` | yes | — | — | TEXT (ISO-8601/date; normalize timezone) |
| `result` | `jsonb` | yes | — | — | TEXT (validated JSON) |

### `public.if_document_copy_cleanup_log`

- Reported rows: 584
- RLS: enabled
- Primary key: `storage_path`

| Column | PostgreSQL type | Nullable | Default | Check | Candidate D1 type |
|---|---|---:|---|---|---|
| `storage_path` | `text` | no | — | — | TEXT |
| `request_id` | `uuid` | no | — | — | TEXT (UUID canonical string) |
| `bytes` | `bigint` | no | — | — | INTEGER (verify 64-bit bounds) |
| `outcome` | `text` | no | — | outcome = ANY (ARRAY['removed'::text, 'blocked'::text]) | TEXT |
| `logged_at` | `timestamp with time zone` | no | now() | — | TEXT (ISO-8601/date; normalize timezone) |

## Explicitly unresolved before D1 DDL

- Full production index and constraint definitions must be mapped to each table, including unique/partial indexes and delete/update actions.
- Source SQL migrations and production ledger differ; no inferred filename match should be treated as proof of applied behavior.
- Auth user/session data is outside this public-table inventory. Define and test session verification and role/partner lookup before routes are exposed.
- R2 objects and source rows need a secure export/transfer and hash/size reconciliation process. Metadata counts alone are not a backup.
- Add D1 integration tests for each constraint replacement, authorization path, retry/idempotency behavior, and rollback before migration approval.

## Gate

This manifest improves coverage of the 44-table column inventory; it is not a complete schema migration and does not authorize production cutover. No production data or settings were changed.
