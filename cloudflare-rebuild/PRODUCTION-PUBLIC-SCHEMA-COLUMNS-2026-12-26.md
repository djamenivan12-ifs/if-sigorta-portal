# Production public schema — column and relationship inventory

Read-only metadata obtained from the connected Supabase production project on 2026-12-26. No business-row contents queried. This is an inventory, not an executable D1 migration; row counts are approximate metadata.

Tables inspected: 44.

## Table details

### `public.provinces` — reported rows: 81; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `external_id` | `integer` | yes |  |  |
| `name` | `text` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.districts(province_id) → public.provinces(id)` (constraint `districts_province_id_fkey`)
- `public.clients(province_id) → public.provinces(id)` (constraint `clients_province_id_fkey`)

### `public.districts` — reported rows: 973; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `external_id` | `integer` | yes |  |  |
| `province_id` | `bigint` | no |  |  |
| `name` | `text` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.districts(province_id) → public.provinces(id)` (constraint `districts_province_id_fkey`)
- `public.neighborhoods(district_id) → public.districts(id)` (constraint `neighborhoods_district_id_fkey`)
- `public.clients(district_id) → public.districts(id)` (constraint `clients_district_id_fkey`)

### `public.neighborhoods` — reported rows: 32068; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `external_id` | `integer` | yes |  |  |
| `district_id` | `bigint` | no |  |  |
| `name` | `text` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.clients(neighborhood_id) → public.neighborhoods(id)` (constraint `clients_neighborhood_id_fkey`)
- `public.neighborhoods(district_id) → public.districts(id)` (constraint `neighborhoods_district_id_fkey`)

### `public.clients` — reported rows: 175; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `last_name` | `text` | no |  |  |
| `first_name` | `text` | no |  |  |
| `father_name` | `text` | no |  |  |
| `birth_date` | `date` | no |  |  |
| `gender` | `text` | no |  | gender = ANY (ARRAY['male'::text, 'female'::text]) |
| `nationality` | `text` | no |  |  |
| `whatsapp_country_code` | `text` | no |  |  |
| `whatsapp_number` | `text` | no |  |  |
| `province_id` | `bigint` | yes |  |  |
| `district_id` | `bigint` | yes |  |  |
| `neighborhood_id` | `bigint` | yes |  |  |
| `street` | `text` | no |  |  |
| `building_number` | `text` | no |  |  |
| `apartment_number` | `text` | yes |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.clients(province_id) → public.provinces(id)` (constraint `clients_province_id_fkey`)
- `public.clients(district_id) → public.districts(id)` (constraint `clients_district_id_fkey`)
- `public.clients(neighborhood_id) → public.neighborhoods(id)` (constraint `clients_neighborhood_id_fkey`)
- `public.insurance_renewals(client_id) → public.clients(id)` (constraint `insurance_renewals_client_id_fkey`)
- `public.client_notes(client_id) → public.clients(id)` (constraint `client_notes_client_id_fkey`)
- `public.insurance_requests(client_id) → public.clients(id)` (constraint `insurance_requests_client_id_fkey`)

### `public.insurance_requests` — reported rows: 156; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `request_code` | `text` | no |  |  |
| `client_id` | `uuid` | no |  |  |
| `kimlik_number` | `text` | yes |  |  |
| `kimlik_expiration_date` | `date` | yes |  |  |
| `passport_number` | `text` | no |  |  |
| `insurance_duration_years` | `integer` | no |  | insurance_duration_years = ANY (ARRAY[1, 2]) |
| `calculated_age` | `integer` | no |  | calculated_age IS NULL OR calculated_age >= 0 |
| `calculated_price` | `numeric` | no |  | calculated_price IS NULL OR calculated_price >= 0::numeric |
| `status` | `text` | no | 'draft'::text | status = ANY (ARRAY['draft'::text, 'waiting_payment'::text, 'payment_review'::text, 'payment_confirmed'::text, 'policy_preparation'::text, 'policy_available'::text, 'payment_rejected'::text, 'cancelled'::text]) |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |
| `has_kimlik` | `boolean` | no | true |  |
| `insurance_start_date` | `date` | yes |  |  |
| `whatsapp_notified_at` | `timestamp with time zone` | yes |  |  |
| `assigned_agent_id` | `uuid` | yes |  |  |
| `assigned_at` | `timestamp with time zone` | yes |  |  |
| `policy_start_date` | `date` | yes |  |  |
| `policy_end_date` | `date` | yes |  |  |
| `preferred_language` | `text` | no | 'fr'::text | preferred_language = ANY (ARRAY['fr'::text, 'en'::text, 'tr'::text]) |
| `source` | `text` | no | 'direct'::text | source = ANY (ARRAY['direct'::text, 'partner'::text]) |
| `partner_id` | `uuid` | yes |  |  |
| `insurance_company_id` | `uuid` | yes |  |  |
| `actual_insurance_cost` | `numeric` | yes |  | actual_insurance_cost IS NULL OR actual_insurance_cost >= 0::numeric |
| `insurance_company_selected_at` | `timestamp with time zone` | yes |  |  |
| `insurance_company_selected_by` | `uuid` | yes |  |  |
| `insurance_cost_rate_id` | `uuid` | yes |  |  |
| `quote_nationality` | `text` | yes |  |  |
| `nationality_rate_id` | `uuid` | yes |  |  |
| `client_snapshot` | `jsonb` | yes |  |  |
| `submission_fingerprint` | `text` | yes |  |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_renewals(renewed_request_id) → public.insurance_requests(id)` (constraint `insurance_renewals_renewed_request_id_fkey`)
- `public.insurance_requests(partner_id) → public.partners(id)` (constraint `insurance_requests_partner_id_fkey`)
- `public.insurance_requests(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_requests_insurance_company_id_fkey`)
- `public.insurance_requests(insurance_cost_rate_id) → public.insurance_cost_rates(id)` (constraint `insurance_requests_insurance_cost_rate_id_fkey`)
- `public.insurance_requests(nationality_rate_id) → public.insurance_nationality_rates(id)` (constraint `insurance_requests_nationality_rate_id_fkey`)
- `public.payment_decision_operations(request_id) → public.insurance_requests(id)` (constraint `payment_decision_operations_request_id_fkey`)
- `public.workflow_operations(request_id) → public.insurance_requests(id)` (constraint `workflow_operations_request_id_fkey`)
- `public.notification_outbox(request_id) → public.insurance_requests(id)` (constraint `notification_outbox_request_id_fkey`)
- `public.client_refunds(request_id) → public.insurance_requests(id)` (constraint `client_refunds_request_id_fkey`)
- `public.payment_reminders(request_id) → public.insurance_requests(id)` (constraint `payment_reminders_request_id_fkey`)
- `public.cancelled_archive_queue(request_id) → public.insurance_requests(id)` (constraint `cancelled_archive_queue_request_id_fkey`)
- `public.insurance_requests(client_id) → public.clients(id)` (constraint `insurance_requests_client_id_fkey`)
- `public.payments(request_id) → public.insurance_requests(id)` (constraint `payments_request_id_fkey`)
- `public.insurance_policies(request_id) → public.insurance_requests(id)` (constraint `insurance_policies_request_id_fkey`)
- `public.activity_logs(request_id) → public.insurance_requests(id)` (constraint `activity_logs_request_id_fkey`)
- `public.request_notes(request_id) → public.insurance_requests(id)` (constraint `request_notes_request_id_fkey`)
- `public.insurance_renewals(request_id) → public.insurance_requests(id)` (constraint `insurance_renewals_request_id_fkey`)
- `public.uploaded_documents(request_id) → public.insurance_requests(id)` (constraint `uploaded_documents_request_id_fkey`)

### `public.uploaded_documents` — reported rows: 712; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `request_id` | `uuid` | no |  |  |
| `document_type` | `text` | no |  | document_type = ANY (ARRAY['passport'::text, 'kimlik_front'::text, 'kimlik_back'::text, 'payment_receipt'::text, 'insurance_policy_year_1'::text, 'insurance_policy_year_2'::text]) |
| `storage_path` | `text` | no |  |  |
| `original_file_name` | `text` | no |  |  |
| `mime_type` | `text` | no |  |  |
| `file_size` | `bigint` | yes |  |  |
| `uploaded_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.uploaded_documents(request_id) → public.insurance_requests(id)` (constraint `uploaded_documents_request_id_fkey`)

### `public.payments` — reported rows: 155; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `request_id` | `uuid` | no |  |  |
| `payment_method` | `text` | no |  | payment_method = ANY (ARRAY['bank_transfer'::text, 'card'::text]) |
| `expected_amount` | `numeric` | no |  | expected_amount IS NULL OR expected_amount >= 0::numeric |
| `status` | `text` | no | 'waiting'::text | status = ANY (ARRAY['waiting'::text, 'submitted'::text, 'confirmed'::text, 'rejected'::text]) |
| `submitted_at` | `timestamp with time zone` | yes |  |  |
| `verified_at` | `timestamp with time zone` | yes |  |  |
| `verified_by` | `uuid` | yes |  |  |
| `rejection_reason` | `text` | yes |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.payments(request_id) → public.insurance_requests(id)` (constraint `payments_request_id_fkey`)
- `public.client_refunds(payment_id) → public.payments(id)` (constraint `client_refunds_payment_id_fkey`)
- `public.payment_decision_operations(payment_id) → public.payments(id)` (constraint `payment_decision_operations_payment_id_fkey`)

### `public.insurance_policies` — reported rows: 189; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `request_id` | `uuid` | no |  |  |
| `policy_number` | `text` | yes |  |  |
| `issue_date` | `date` | yes |  |  |
| `expiration_date` | `date` | yes |  |  |
| `storage_path` | `text` | no |  |  |
| `uploaded_at` | `timestamp with time zone` | yes |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `policy_year` | `integer` | no |  | policy_year = ANY (ARRAY[1, 2]) |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_policies(request_id) → public.insurance_requests(id)` (constraint `insurance_policies_request_id_fkey`)

### `public.insurance_prices` — reported rows: 8; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `minimum_age` | `integer` | no |  |  |
| `maximum_age` | `integer` | no |  |  |
| `duration_years` | `integer` | no |  | duration_years = ANY (ARRAY[1, 2]) |
| `price` | `numeric` | no |  | price >= 0::numeric |
| `active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

### `public.activity_logs` — reported rows: 1368; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `request_id` | `uuid` | no |  |  |
| `user_id` | `uuid` | yes |  |  |
| `action` | `text` | no |  |  |
| `description` | `text` | yes |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.activity_logs(user_id) → auth.users(id)` (constraint `activity_logs_user_id_fkey`)
- `public.activity_logs(request_id) → public.insurance_requests(id)` (constraint `activity_logs_request_id_fkey`)

### `public.request_notes` — reported rows: 0; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `request_id` | `uuid` | no |  |  |
| `user_id` | `uuid` | yes |  |  |
| `content` | `text` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.request_notes(user_id) → auth.users(id)` (constraint `request_notes_user_id_fkey`)
- `public.request_notes(request_id) → public.insurance_requests(id)` (constraint `request_notes_request_id_fkey`)

### `public.client_notes` — reported rows: 0; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `client_id` | `uuid` | no |  |  |
| `user_id` | `uuid` | yes |  |  |
| `content` | `text` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.client_notes(client_id) → public.clients(id)` (constraint `client_notes_client_id_fkey`)

### `public.insurance_renewals` — reported rows: 131; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `request_id` | `uuid` | no |  |  |
| `client_id` | `uuid` | no |  |  |
| `status` | `text` | no | 'pending'::text | status = ANY (ARRAY['pending'::text, 'contacted'::text, 'interested'::text, 'renewed'::text, 'declined'::text]) |
| `reminder_30_sent_at` | `timestamp with time zone` | yes |  |  |
| `reminder_15_sent_at` | `timestamp with time zone` | yes |  |  |
| `reminder_7_sent_at` | `timestamp with time zone` | yes |  |  |
| `contacted_at` | `timestamp with time zone` | yes |  |  |
| `renewed_request_id` | `uuid` | yes |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_renewals(client_id) → public.clients(id)` (constraint `insurance_renewals_client_id_fkey`)
- `public.insurance_renewals(request_id) → public.insurance_requests(id)` (constraint `insurance_renewals_request_id_fkey`)
- `public.insurance_renewals(renewed_request_id) → public.insurance_requests(id)` (constraint `insurance_renewals_renewed_request_id_fkey`)

### `public.agent_profiles` — reported rows: 2; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `user_id` | `uuid` | no |  |  |
| `full_name` | `text` | no |  |  |
| `role` | `text` | no |  | role = ANY (ARRAY['agent'::text, 'admin'::text]) |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `user_id`

**Foreign keys visible from this metadata:**
- `public.agent_profiles(user_id) → auth.users(id)` (constraint `agent_profiles_user_id_fkey`)

### `public.insurance_price_ranges` — reported rows: 8; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `minimum_age` | `integer` | no |  |  |
| `maximum_age` | `integer` | no |  |  |
| `one_year_price` | `numeric` | no |  |  |
| `two_year_price` | `numeric` | no |  |  |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

### `public.bank_settings` — reported rows: 1; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `beneficiary` | `text` | no |  |  |
| `bank_name` | `text` | no |  |  |
| `iban` | `text` | no |  |  |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

### `public.contact_settings` — reported rows: 2; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `whatsapp_country_code` | `text` | no | '+90'::text |  |
| `whatsapp_number` | `text` | no |  |  |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

### `public.api_rate_limits` — reported rows: 1415; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `namespace` | `text` | no |  |  |
| `identifier_hash` | `text` | no |  |  |
| `window_started_at` | `timestamp with time zone` | no | now() |  |
| `request_count` | `integer` | no | 0 |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `namespace`, `identifier_hash`

### `public.partners` — reported rows: 7; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `code` | `text` | no |  | length(TRIM(BOTH FROM code)) > 0 |
| `company_name` | `text` | no |  | length(TRIM(BOTH FROM company_name)) > 0 |
| `manager_name` | `text` | no |  |  |
| `email` | `text` | no |  | length(TRIM(BOTH FROM email)) > 0 |
| `whatsapp_country_code` | `text` | no |  |  |
| `whatsapp_number` | `text` | no |  |  |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |
| `auth_user_id` | `uuid` | yes |  |  |
| `preferred_language` | `text` | no | 'fr'::text | preferred_language = ANY (ARRAY['fr'::text, 'en'::text, 'tr'::text]) |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_requests(partner_id) → public.partners(id)` (constraint `insurance_requests_partner_id_fkey`)
- `public.partner_price_ranges(partner_id) → public.partners(id)` (constraint `partner_price_ranges_partner_id_fkey`)
- `public.partners(auth_user_id) → auth.users(id)` (constraint `partners_auth_user_id_fkey`)
- `public.partner_submission_operations(partner_id) → public.partners(id)` (constraint `partner_submission_operations_partner_id_fkey`)
- `public.partner_request_drafts(partner_id) → public.partners(id)` (constraint `partner_request_drafts_partner_id_fkey`)

### `public.partner_price_ranges` — reported rows: 56; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `partner_id` | `uuid` | no |  |  |
| `minimum_age` | `integer` | no |  |  |
| `maximum_age` | `integer` | no |  |  |
| `one_year_price` | `numeric` | no |  | one_year_price >= 0::numeric |
| `two_year_price` | `numeric` | no |  | two_year_price >= 0::numeric |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.partner_price_ranges(partner_id) → public.partners(id)` (constraint `partner_price_ranges_partner_id_fkey`)

### `public.insurance_companies` — reported rows: 2; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `name` | `text` | no |  |  |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |
| `business_code` | `text` | yes |  |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_nationality_rates(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_nationality_rates_insurance_company_id_fkey`)
- `public.insurance_company_withdrawals(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_company_withdrawals_insurance_company_id_fkey`)
- `public.insurance_cost_rate_history(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_cost_rate_history_insurance_company_id_fkey`)
- `public.insurance_requests(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_requests_insurance_company_id_fkey`)
- `public.insurance_company_deposits(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_company_deposits_insurance_company_id_fkey`)
- `public.insurance_cost_rates(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_cost_rates_insurance_company_id_fkey`)

### `public.insurance_cost_rates` — reported rows: 32; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `insurance_company_id` | `uuid` | no |  |  |
| `min_age` | `integer` | no |  | min_age >= 0 |
| `max_age` | `integer` | no |  |  |
| `duration_years` | `integer` | no |  | duration_years = ANY (ARRAY[1, 2]) |
| `real_cost` | `numeric` | no |  | real_cost >= 0::numeric |
| `effective_from` | `date` | no | CURRENT_DATE |  |
| `is_active` | `boolean` | no | true |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_cost_rates(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_cost_rates_insurance_company_id_fkey`)
- `public.insurance_cost_rate_history(insurance_cost_rate_id) → public.insurance_cost_rates(id)` (constraint `insurance_cost_rate_history_insurance_cost_rate_id_fkey`)
- `public.insurance_requests(insurance_cost_rate_id) → public.insurance_cost_rates(id)` (constraint `insurance_requests_insurance_cost_rate_id_fkey`)

### `public.insurance_company_deposits` — reported rows: 58; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `insurance_company_id` | `uuid` | no |  |  |
| `amount` | `numeric` | no |  | amount > 0::numeric |
| `deposit_date` | `date` | no | CURRENT_DATE |  |
| `payment_method` | `text` | yes |  |  |
| `reference` | `text` | yes |  |  |
| `note` | `text` | yes |  |  |
| `created_by` | `uuid` | yes |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_company_deposits(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_company_deposits_insurance_company_id_fkey`)

### `public.insurance_cost_rate_history` — reported rows: 78; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `insurance_cost_rate_id` | `uuid` | no |  |  |
| `insurance_company_id` | `uuid` | no |  |  |
| `min_age` | `integer` | no |  |  |
| `max_age` | `integer` | no |  |  |
| `duration_years` | `integer` | no |  | duration_years = ANY (ARRAY[1, 2]) |
| `real_cost` | `numeric` | no |  |  |
| `effective_from` | `date` | no |  |  |
| `is_active` | `boolean` | no |  |  |
| `changed_by` | `uuid` | yes |  |  |
| `changed_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_cost_rate_history(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_cost_rate_history_insurance_company_id_fkey`)
- `public.insurance_cost_rate_history(insurance_cost_rate_id) → public.insurance_cost_rates(id)` (constraint `insurance_cost_rate_history_insurance_cost_rate_id_fkey`)

### `public.accounting_operations` — reported rows: 70; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no |  |  |
| `actor` | `uuid` | no |  |  |
| `action` | `text` | no |  |  |
| `payload` | `jsonb` | no |  |  |
| `result` | `jsonb` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

### `public.insurance_company_withdrawals` — reported rows: 10; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `insurance_company_id` | `uuid` | no |  |  |
| `amount` | `numeric` | no |  | amount > 0::numeric AND amount <= 999999999.99 AND amount = round(amount, 2) |
| `withdrawal_date` | `date` | no |  |  |
| `reason` | `text` | no |  | length(btrim(reason)) >= 1 AND length(btrim(reason)) <= 1000 |
| `reference` | `text` | yes |  | length(reference) <= 200 |
| `created_by` | `uuid` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `cancelled_at` | `timestamp with time zone` | yes |  |  |
| `cancelled_by` | `uuid` | yes |  |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_company_withdrawals(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_company_withdrawals_insurance_company_id_fkey`)

### `public.insurance_nationality_rates` — reported rows: 5; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `insurance_company_id` | `uuid` | no |  |  |
| `nationality` | `text` | no |  | nationality = 'CG'::text |
| `min_age` | `integer` | no |  | min_age >= 0 |
| `max_age` | `integer` | no |  |  |
| `one_year_cost` | `numeric` | no |  | one_year_cost >= 0::numeric AND one_year_cost = round(one_year_cost, 2) |
| `two_year_cost` | `numeric` | no |  | two_year_cost >= 0::numeric AND two_year_cost = round(two_year_cost, 2) |
| `one_year_price` | `numeric` | no |  | one_year_price > 0::numeric AND one_year_price = round(one_year_price, 2) |
| `two_year_price` | `numeric` | no |  | two_year_price > 0::numeric AND two_year_price = round(two_year_price, 2) |
| `effective_from` | `date` | no |  |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.insurance_requests(nationality_rate_id) → public.insurance_nationality_rates(id)` (constraint `insurance_requests_nationality_rate_id_fkey`)
- `public.insurance_nationality_rates(insurance_company_id) → public.insurance_companies(id)` (constraint `insurance_nationality_rates_insurance_company_id_fkey`)

### `public.insurer_request_events` — reported rows: 841; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `bigint` | no |  |  |
| `request_id` | `uuid` | no |  |  |
| `captured_at` | `timestamp with time zone` | no | clock_timestamp() |  |
| `event_type` | `text` | no |  | event_type = ANY (ARRAY['baseline'::text, 'change'::text, 'delete'::text]) |
| `snapshot` | `jsonb` | no |  |  |

**Primary key:** `id`

### `public.accounting_capture_metadata` — reported rows: 1; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `boolean` | no | true | id |
| `started_at` | `timestamp with time zone` | no | clock_timestamp() |  |

**Primary key:** `id`

### `public.payment_decision_operations` — reported rows: 147; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no |  |  |
| `actor` | `uuid` | no |  |  |
| `request_id` | `uuid` | no |  |  |
| `payment_id` | `uuid` | no |  |  |
| `payload` | `jsonb` | no |  |  |
| `result` | `jsonb` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.payment_decision_operations(request_id) → public.insurance_requests(id)` (constraint `payment_decision_operations_request_id_fkey`)
- `public.payment_decision_operations(payment_id) → public.payments(id)` (constraint `payment_decision_operations_payment_id_fkey`)

### `public.workflow_operations` — reported rows: 298; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `request_id` | `uuid` | no |  |  |
| `operation_key` | `text` | no |  |  |
| `actor_id` | `uuid` | yes |  |  |
| `payload` | `jsonb` | no |  |  |
| `result` | `jsonb` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `request_id`, `operation_key`

**Foreign keys visible from this metadata:**
- `public.workflow_operations(request_id) → public.insurance_requests(id)` (constraint `workflow_operations_request_id_fkey`)

### `public.notification_outbox` — reported rows: 297; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `event_key` | `text` | no |  |  |
| `request_id` | `uuid` | yes |  |  |
| `template` | `text` | no |  |  |
| `payload` | `jsonb` | no |  |  |
| `status` | `text` | no | 'pending'::text | status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text]) |
| `attempts` | `integer` | no | 0 |  |
| `available_at` | `timestamp with time zone` | no | now() |  |
| `lease_token` | `uuid` | yes |  |  |
| `leased_at` | `timestamp with time zone` | yes |  |  |
| `last_error` | `text` | yes |  |  |
| `sent_at` | `timestamp with time zone` | yes |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `provider_message_id` | `text` | yes |  |  |
| `delivery_status` | `text` | yes |  | delivery_status = ANY (ARRAY['accepted'::text, 'sent'::text, 'delivered'::text, 'read'::text, 'failed'::text, 'delivery_delayed'::text, 'bounced'::text, 'complained'::text, 'suppressed'::text]) |
| `delivery_updated_at` | `timestamp with time zone` | yes |  |  |
| `delivery_error` | `text` | yes |  |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.notification_outbox(request_id) → public.insurance_requests(id)` (constraint `notification_outbox_request_id_fkey`)

### `public.partner_submission_operations` — reported rows: 22; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `partner_id` | `uuid` | no |  |  |
| `submission_id` | `uuid` | no |  |  |
| `actor_id` | `uuid` | no |  |  |
| `payload` | `jsonb` | no |  |  |
| `result` | `jsonb` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `partner_id`, `submission_id`

**Foreign keys visible from this metadata:**
- `public.partner_submission_operations(partner_id) → public.partners(id)` (constraint `partner_submission_operations_partner_id_fkey`)

### `public.partner_request_drafts` — reported rows: 3; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `partner_id` | `uuid` | no |  |  |
| `payload` | `jsonb` | no |  |  |
| `version` | `bigint` | no | 1 |  |
| `updated_at` | `timestamp with time zone` | no | now() |  |
| `expires_at` | `timestamp with time zone` | no | (now() + '7 days'::interval) |  |

**Primary key:** `partner_id`

**Foreign keys visible from this metadata:**
- `public.partner_request_drafts(partner_id) → public.partners(id)` (constraint `partner_request_drafts_partner_id_fkey`)

### `public.bank_settings_history` — reported rows: 0; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no | gen_random_uuid() |  |
| `actor_id` | `uuid` | no |  |  |
| `snapshot` | `jsonb` | no |  |  |
| `changed_at` | `timestamp with time zone` | no | clock_timestamp() |  |

**Primary key:** `id`

### `public.document_preparations` — reported rows: 1337; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `storage_path` | `text` | no |  |  |
| `source_path` | `text` | yes |  |  |
| `request_id` | `uuid` | yes |  |  |
| `state` | `text` | no | 'prepared'::text | state = ANY (ARRAY['prepared'::text, 'adopted'::text, 'deleting'::text, 'deleted'::text]) |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `expires_at` | `timestamp with time zone` | no | (now() + '24:00:00'::interval) |  |
| `leased_at` | `timestamp with time zone` | yes |  |  |

**Primary key:** `storage_path`

### `public.client_refunds` — reported rows: 0; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no |  |  |
| `payment_id` | `uuid` | no |  |  |
| `request_id` | `uuid` | no |  |  |
| `amount` | `numeric` | no |  | amount > 0::numeric AND amount <= 999999999.99 |
| `refund_date` | `date` | no |  |  |
| `payment_method` | `text` | no |  | payment_method = ANY (ARRAY['bank_transfer'::text, 'cash'::text, 'card'::text, 'other'::text]) |
| `reason` | `text` | no |  | length(btrim(reason)) >= 1 AND length(btrim(reason)) <= 1000 |
| `reference` | `text` | no |  | length(btrim(reference)) >= 1 AND length(btrim(reference)) <= 200 |
| `proof_path` | `text` | yes |  |  |
| `created_by` | `uuid` | no |  |  |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `voided_at` | `timestamp with time zone` | yes |  |  |
| `voided_by` | `uuid` | yes |  |  |
| `void_reason` | `text` | yes |  |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.client_refunds(request_id) → public.insurance_requests(id)` (constraint `client_refunds_request_id_fkey`)
- `public.client_refunds(payment_id) → public.payments(id)` (constraint `client_refunds_payment_id_fkey`)

### `public.payment_reminders` — reported rows: 0; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `request_id` | `uuid` | no |  |  |
| `token` | `uuid` | no | gen_random_uuid() |  |
| `status` | `text` | no | 'processing'::text | status = ANY (ARRAY['processing'::text, 'sent'::text, 'skipped'::text, 'failed'::text]) |
| `created_at` | `timestamp with time zone` | no | now() |  |
| `finished_at` | `timestamp with time zone` | yes |  |  |
| `provider_message_id` | `text` | yes |  |  |

**Primary key:** `request_id`

**Foreign keys visible from this metadata:**
- `public.payment_reminders(request_id) → public.insurance_requests(id)` (constraint `payment_reminders_request_id_fkey`)

### `public.cancelled_request_archives` — reported rows: 30; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `id` | `uuid` | no |  |  |
| `request_code` | `text` | no |  |  |
| `storage_path` | `text` | no |  |  |
| `sha256` | `text` | no |  | sha256 ~ '^[a-f0-9]{64}$'::text |
| `has_financial` | `boolean` | no |  |  |
| `archived_at` | `timestamp with time zone` | no | clock_timestamp() |  |

**Primary key:** `id`

**Foreign keys visible from this metadata:**
- `public.cancelled_archive_files(archive_id) → public.cancelled_request_archives(id)` (constraint `cancelled_archive_files_archive_id_fkey`)

### `public.cancelled_archive_files` — reported rows: 73; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `archive_id` | `uuid` | no |  |  |
| `bucket_id` | `text` | no |  |  |
| `storage_path` | `text` | no |  |  |

**Primary key:** `archive_id`, `bucket_id`, `storage_path`

**Foreign keys visible from this metadata:**
- `public.cancelled_archive_files(archive_id) → public.cancelled_request_archives(id)` (constraint `cancelled_archive_files_archive_id_fkey`)

### `public.cancelled_archive_queue` — reported rows: 1; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `request_id` | `uuid` | no |  |  |
| `queued_at` | `timestamp with time zone` | no | clock_timestamp() |  |
| `leased_at` | `timestamp with time zone` | yes |  |  |
| `attempts` | `integer` | no | 0 |  |
| `last_error` | `text` | yes |  |  |

**Primary key:** `request_id`

**Foreign keys visible from this metadata:**
- `public.cancelled_archive_queue(request_id) → public.insurance_requests(id)` (constraint `cancelled_archive_queue_request_id_fkey`)

### `public.cancelled_archive_tokens` — reported rows: 1; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `token_hash` | `text` | no |  |  |
| `expires_at` | `timestamp with time zone` | no |  |  |
| `used_at` | `timestamp with time zone` | yes |  |  |

**Primary key:** `token_hash`

### `public.if_document_copy_cleanup_tokens` — reported rows: 610; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `token_hash` | `text` | no |  |  |
| `expires_at` | `timestamp with time zone` | no |  |  |
| `used_at` | `timestamp with time zone` | yes |  |  |
| `finished_at` | `timestamp with time zone` | yes |  |  |
| `result` | `jsonb` | yes |  |  |

**Primary key:** `token_hash`

### `public.if_document_copy_cleanup_log` — reported rows: 584; RLS: enabled

| Column | PostgreSQL type | Nullable | Default | Check |
|---|---|---:|---|---|
| `storage_path` | `text` | no |  |  |
| `request_id` | `uuid` | no |  |  |
| `bytes` | `bigint` | no |  |  |
| `outcome` | `text` | no |  | outcome = ANY (ARRAY['removed'::text, 'blocked'::text]) |
| `logged_at` | `timestamp with time zone` | no | now() |  |

**Primary key:** `storage_path`

## Limits
- This listing exposes columns, primary keys and reported foreign-key constraints, but not all index definitions, trigger/function bodies, RLS policy expressions, grants, generated expressions, or storage object inventory.
- Some FKs are surfaced under the referenced table, so the inventory can contain the same relationship in more than one table section.
- Production migration history differs from the repository's tracked SQL migration inventory. Do not infer production migration state from file names alone.
- No schema was changed. No personal data values or file contents were read.