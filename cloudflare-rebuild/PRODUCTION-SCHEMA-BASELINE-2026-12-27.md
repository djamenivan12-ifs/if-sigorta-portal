# Production public-schema metadata baseline — 2026-12-27

## Scope and safety

- Read-only metadata inventory from the connected Supabase project; no business-row contents, passport/Kimlik values, phone numbers, tokens, document bytes, or credentials were queried.
- This file captures table/column metadata, primary keys, foreign-key relationships, RLS enabled flags, and provider-reported row counts only.
- Counts are provider-reported estimates, not a transactionally consistent snapshot. Re-query counts at the rehearsal/migration window.
- This is not a backup, not an export, and not proof that the D1 target schema is complete.
- Project reference is intentionally omitted from this committed report; use the authenticated Supabase connection for source identity.

## Summary

- Public tables reported: **44**
- Columns reported: **345**
- Tables with RLS enabled: **44**
- Migration ledger entries: **16**

## Table inventory

### `public.accounting_capture_metadata`

- Provider-reported rows: 1
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — boolean — default: `true` — check: `id`
  - `started_at` — timestamp with time zone — default: `clock_timestamp()`

### `public.accounting_operations`

- Provider-reported rows: 70
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid
  - `actor` — uuid
  - `action` — text
  - `payload` — jsonb
  - `result` — jsonb
  - `created_at` — timestamp with time zone — default: `now()`

### `public.activity_logs`

- Provider-reported rows: 1368
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `request_id` — uuid
  - `user_id` — uuid — nullable
  - `action` — text
  - `description` — text — nullable
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - activity_logs_user_id_fkey: `user_id` → auth.users(`id`)
  - activity_logs_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.agent_profiles`

- Provider-reported rows: 2
- RLS enabled: yes
- Primary key: `user_id`
- Columns:
  - `user_id` — uuid
  - `full_name` — text
  - `role` — text — check: `role = ANY (ARRAY['agent'::text, 'admin'::text])`
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - agent_profiles_user_id_fkey: `user_id` → auth.users(`id`)

### `public.api_rate_limits`

- Provider-reported rows: 1415
- RLS enabled: yes
- Primary key: `namespace`, `identifier_hash`
- Columns:
  - `namespace` — text
  - `identifier_hash` — text
  - `window_started_at` — timestamp with time zone — default: `now()`
  - `request_count` — integer — default: `0`
  - `updated_at` — timestamp with time zone — default: `now()`

### `public.bank_settings`

- Provider-reported rows: 1
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `beneficiary` — text
  - `bank_name` — text
  - `iban` — text
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`

### `public.bank_settings_history`

- Provider-reported rows: 0
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `actor_id` — uuid
  - `snapshot` — jsonb
  - `changed_at` — timestamp with time zone — default: `clock_timestamp()`

### `public.cancelled_archive_files`

- Provider-reported rows: 73
- RLS enabled: yes
- Primary key: `archive_id`, `bucket_id`, `storage_path`
- Columns:
  - `archive_id` — uuid
  - `bucket_id` — text
  - `storage_path` — text
- Outgoing foreign keys:
  - cancelled_archive_files_archive_id_fkey: `archive_id` → public.cancelled_request_archives(`id`)

### `public.cancelled_archive_queue`

- Provider-reported rows: 1
- RLS enabled: yes
- Primary key: `request_id`
- Columns:
  - `request_id` — uuid
  - `queued_at` — timestamp with time zone — default: `clock_timestamp()`
  - `leased_at` — timestamp with time zone — nullable
  - `attempts` — integer — default: `0`
  - `last_error` — text — nullable
- Outgoing foreign keys:
  - cancelled_archive_queue_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.cancelled_archive_tokens`

- Provider-reported rows: 1
- RLS enabled: yes
- Primary key: `token_hash`
- Columns:
  - `token_hash` — text
  - `expires_at` — timestamp with time zone
  - `used_at` — timestamp with time zone — nullable

### `public.cancelled_request_archives`

- Provider-reported rows: 30
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid
  - `request_code` — text
  - `storage_path` — text — unique
  - `sha256` — text — check: `sha256 ~ '^[a-f0-9]{64}$'::text`
  - `has_financial` — boolean
  - `archived_at` — timestamp with time zone — default: `clock_timestamp()`

### `public.client_notes`

- Provider-reported rows: 0
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `client_id` — uuid
  - `user_id` — uuid — nullable
  - `content` — text
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - client_notes_client_id_fkey: `client_id` → public.clients(`id`)

### `public.client_refunds`

- Provider-reported rows: 0
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid
  - `payment_id` — uuid
  - `request_id` — uuid
  - `amount` — numeric — check: `amount > 0::numeric AND amount <= 999999999.99`
  - `refund_date` — date
  - `payment_method` — text — check: `payment_method = ANY (ARRAY['bank_transfer'::text, 'cash'::text, 'card'::text, 'other'::text])`
  - `reason` — text — check: `length(btrim(reason)) >= 1 AND length(btrim(reason)) <= 1000`
  - `reference` — text — check: `length(btrim(reference)) >= 1 AND length(btrim(reference)) <= 200`
  - `proof_path` — text — nullable
  - `created_by` — uuid
  - `created_at` — timestamp with time zone — default: `now()`
  - `voided_at` — timestamp with time zone — nullable
  - `voided_by` — uuid — nullable
  - `void_reason` — text — nullable
- Outgoing foreign keys:
  - client_refunds_request_id_fkey: `request_id` → public.insurance_requests(`id`)
  - client_refunds_payment_id_fkey: `payment_id` → public.payments(`id`)

### `public.clients`

- Provider-reported rows: 175
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `last_name` — text
  - `first_name` — text
  - `father_name` — text
  - `birth_date` — date
  - `gender` — text — check: `gender = ANY (ARRAY['male'::text, 'female'::text])`
  - `nationality` — text
  - `whatsapp_country_code` — text
  - `whatsapp_number` — text
  - `province_id` — bigint — nullable
  - `district_id` — bigint — nullable
  - `neighborhood_id` — bigint — nullable
  - `street` — text
  - `building_number` — text
  - `apartment_number` — text — nullable
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - clients_province_id_fkey: `province_id` → public.provinces(`id`)
  - clients_district_id_fkey: `district_id` → public.districts(`id`)
  - clients_neighborhood_id_fkey: `neighborhood_id` → public.neighborhoods(`id`)

### `public.contact_settings`

- Provider-reported rows: 2
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `whatsapp_country_code` — text — default: `'+90'::text`
  - `whatsapp_number` — text
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`

### `public.districts`

- Provider-reported rows: 973
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `external_id` — integer — nullable — unique
  - `province_id` — bigint
  - `name` — text
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - districts_province_id_fkey: `province_id` → public.provinces(`id`)

### `public.document_preparations`

- Provider-reported rows: 1337
- RLS enabled: yes
- Primary key: `storage_path`
- Columns:
  - `storage_path` — text
  - `source_path` — text — nullable
  - `request_id` — uuid — nullable
  - `state` — text — default: `'prepared'::text` — check: `state = ANY (ARRAY['prepared'::text, 'adopted'::text, 'deleting'::text, 'deleted'::text])`
  - `created_at` — timestamp with time zone — default: `now()`
  - `expires_at` — timestamp with time zone — default: `(now() + '24:00:00'::interval)`
  - `leased_at` — timestamp with time zone — nullable

### `public.if_document_copy_cleanup_log`

- Provider-reported rows: 584
- RLS enabled: yes
- Primary key: `storage_path`
- Columns:
  - `storage_path` — text
  - `request_id` — uuid
  - `bytes` — bigint
  - `outcome` — text — check: `outcome = ANY (ARRAY['removed'::text, 'blocked'::text])`
  - `logged_at` — timestamp with time zone — default: `now()`

### `public.if_document_copy_cleanup_tokens`

- Provider-reported rows: 650
- RLS enabled: yes
- Primary key: `token_hash`
- Columns:
  - `token_hash` — text
  - `expires_at` — timestamp with time zone
  - `used_at` — timestamp with time zone — nullable
  - `finished_at` — timestamp with time zone — nullable
  - `result` — jsonb — nullable

### `public.insurance_companies`

- Provider-reported rows: 2
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `name` — text
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
  - `business_code` — text — nullable — unique

### `public.insurance_company_deposits`

- Provider-reported rows: 58
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `insurance_company_id` — uuid
  - `amount` — numeric — check: `amount > 0::numeric`
  - `deposit_date` — date — default: `CURRENT_DATE`
  - `payment_method` — text — nullable
  - `reference` — text — nullable
  - `note` — text — nullable
  - `created_by` — uuid — nullable
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - insurance_company_deposits_insurance_company_id_fkey: `insurance_company_id` → public.insurance_companies(`id`)

### `public.insurance_company_withdrawals`

- Provider-reported rows: 10
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `insurance_company_id` — uuid
  - `amount` — numeric — check: `amount > 0::numeric AND amount <= 999999999.99 AND amount = round(amount, 2)`
  - `withdrawal_date` — date
  - `reason` — text — check: `length(btrim(reason)) >= 1 AND length(btrim(reason)) <= 1000`
  - `reference` — text — nullable — check: `length(reference) <= 200`
  - `created_by` — uuid
  - `created_at` — timestamp with time zone — default: `now()`
  - `cancelled_at` — timestamp with time zone — nullable
  - `cancelled_by` — uuid — nullable
- Outgoing foreign keys:
  - insurance_company_withdrawals_insurance_company_id_fkey: `insurance_company_id` → public.insurance_companies(`id`)

### `public.insurance_cost_rate_history`

- Provider-reported rows: 78
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `insurance_cost_rate_id` — uuid
  - `insurance_company_id` — uuid
  - `min_age` — integer
  - `max_age` — integer
  - `duration_years` — integer — check: `duration_years = ANY (ARRAY[1, 2])`
  - `real_cost` — numeric
  - `effective_from` — date
  - `is_active` — boolean
  - `changed_by` — uuid — nullable
  - `changed_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - insurance_cost_rate_history_insurance_company_id_fkey: `insurance_company_id` → public.insurance_companies(`id`)
  - insurance_cost_rate_history_insurance_cost_rate_id_fkey: `insurance_cost_rate_id` → public.insurance_cost_rates(`id`)

### `public.insurance_cost_rates`

- Provider-reported rows: 32
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `insurance_company_id` — uuid
  - `min_age` — integer — check: `min_age >= 0`
  - `max_age` — integer
  - `duration_years` — integer — check: `duration_years = ANY (ARRAY[1, 2])`
  - `real_cost` — numeric — check: `real_cost >= 0::numeric`
  - `effective_from` — date — default: `CURRENT_DATE`
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - insurance_cost_rates_insurance_company_id_fkey: `insurance_company_id` → public.insurance_companies(`id`)

### `public.insurance_nationality_rates`

- Provider-reported rows: 5
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `insurance_company_id` — uuid
  - `nationality` — text — check: `nationality = 'CG'::text`
  - `min_age` — integer — check: `min_age >= 0`
  - `max_age` — integer
  - `one_year_cost` — numeric — check: `one_year_cost >= 0::numeric AND one_year_cost = round(one_year_cost, 2)`
  - `two_year_cost` — numeric — check: `two_year_cost >= 0::numeric AND two_year_cost = round(two_year_cost, 2)`
  - `one_year_price` — numeric — check: `one_year_price > 0::numeric AND one_year_price = round(one_year_price, 2)`
  - `two_year_price` — numeric — check: `two_year_price > 0::numeric AND two_year_price = round(two_year_price, 2)`
  - `effective_from` — date
- Outgoing foreign keys:
  - insurance_nationality_rates_insurance_company_id_fkey: `insurance_company_id` → public.insurance_companies(`id`)

### `public.insurance_policies`

- Provider-reported rows: 189
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `request_id` — uuid
  - `policy_number` — text — nullable
  - `issue_date` — date — nullable
  - `expiration_date` — date — nullable
  - `storage_path` — text
  - `uploaded_at` — timestamp with time zone — nullable
  - `created_at` — timestamp with time zone — default: `now()`
  - `policy_year` — integer — check: `policy_year = ANY (ARRAY[1, 2])`
- Outgoing foreign keys:
  - insurance_policies_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.insurance_price_ranges`

- Provider-reported rows: 8
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `minimum_age` — integer
  - `maximum_age` — integer
  - `one_year_price` — numeric
  - `two_year_price` — numeric
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`

### `public.insurance_prices`

- Provider-reported rows: 8
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `minimum_age` — integer
  - `maximum_age` — integer
  - `duration_years` — integer — check: `duration_years = ANY (ARRAY[1, 2])`
  - `price` — numeric — check: `price >= 0::numeric`
  - `active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`

### `public.insurance_renewals`

- Provider-reported rows: 131
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `request_id` — uuid — unique
  - `client_id` — uuid
  - `status` — text — default: `'pending'::text` — check: `status = ANY (ARRAY['pending'::text, 'contacted'::text, 'interested'::text, 'renewed'::text, 'declined'::text])`
  - `reminder_30_sent_at` — timestamp with time zone — nullable
  - `reminder_15_sent_at` — timestamp with time zone — nullable
  - `reminder_7_sent_at` — timestamp with time zone — nullable
  - `contacted_at` — timestamp with time zone — nullable
  - `renewed_request_id` — uuid — nullable
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - insurance_renewals_client_id_fkey: `client_id` → public.clients(`id`)
  - insurance_renewals_request_id_fkey: `request_id` → public.insurance_requests(`id`)
  - insurance_renewals_renewed_request_id_fkey: `renewed_request_id` → public.insurance_requests(`id`)

### `public.insurance_requests`

- Provider-reported rows: 156
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `request_code` — text — unique
  - `client_id` — uuid
  - `kimlik_number` — text — nullable
  - `kimlik_expiration_date` — date — nullable
  - `passport_number` — text
  - `insurance_duration_years` — integer — check: `insurance_duration_years = ANY (ARRAY[1, 2])`
  - `calculated_age` — integer — check: `calculated_age IS NULL OR calculated_age >= 0`
  - `calculated_price` — numeric — check: `calculated_price IS NULL OR calculated_price >= 0::numeric`
  - `status` — text — default: `'draft'::text` — check: `status = ANY (ARRAY['draft'::text, 'waiting_payment'::text, 'payment_review'::text, 'payment_confirmed'::text, 'policy_preparation'::text, 'policy_available'::text, 'payment_rejected'::text, 'cancelled'::text])`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
  - `has_kimlik` — boolean — default: `true`
  - `insurance_start_date` — date — nullable
  - `whatsapp_notified_at` — timestamp with time zone — nullable
  - `assigned_agent_id` — uuid — nullable
  - `assigned_at` — timestamp with time zone — nullable
  - `policy_start_date` — date — nullable
  - `policy_end_date` — date — nullable
  - `preferred_language` — text — default: `'fr'::text` — check: `preferred_language = ANY (ARRAY['fr'::text, 'en'::text, 'tr'::text])`
  - `source` — text — default: `'direct'::text` — check: `source = ANY (ARRAY['direct'::text, 'partner'::text])`
  - `partner_id` — uuid — nullable
  - `insurance_company_id` — uuid — nullable
  - `actual_insurance_cost` — numeric — nullable — check: `actual_insurance_cost IS NULL OR actual_insurance_cost >= 0::numeric`
  - `insurance_company_selected_at` — timestamp with time zone — nullable
  - `insurance_company_selected_by` — uuid — nullable
  - `insurance_cost_rate_id` — uuid — nullable
  - `quote_nationality` — text — nullable
  - `nationality_rate_id` — uuid — nullable
  - `client_snapshot` — jsonb — nullable
  - `submission_fingerprint` — text — nullable
- Outgoing foreign keys:
  - insurance_requests_partner_id_fkey: `partner_id` → public.partners(`id`)
  - insurance_requests_insurance_company_id_fkey: `insurance_company_id` → public.insurance_companies(`id`)
  - insurance_requests_insurance_cost_rate_id_fkey: `insurance_cost_rate_id` → public.insurance_cost_rates(`id`)
  - insurance_requests_nationality_rate_id_fkey: `nationality_rate_id` → public.insurance_nationality_rates(`id`)
  - insurance_requests_client_id_fkey: `client_id` → public.clients(`id`)

### `public.insurer_request_events`

- Provider-reported rows: 841
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (ALWAYS)
  - `request_id` — uuid
  - `captured_at` — timestamp with time zone — default: `clock_timestamp()`
  - `event_type` — text — check: `event_type = ANY (ARRAY['baseline'::text, 'change'::text, 'delete'::text])`
  - `snapshot` — jsonb

### `public.neighborhoods`

- Provider-reported rows: 32068
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `external_id` — integer — nullable — unique
  - `district_id` — bigint
  - `name` — text
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - neighborhoods_district_id_fkey: `district_id` → public.districts(`id`)

### `public.notification_outbox`

- Provider-reported rows: 297
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `event_key` — text — unique
  - `request_id` — uuid — nullable
  - `template` — text
  - `payload` — jsonb
  - `status` — text — default: `'pending'::text` — check: `status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text])`
  - `attempts` — integer — default: `0`
  - `available_at` — timestamp with time zone — default: `now()`
  - `lease_token` — uuid — nullable
  - `leased_at` — timestamp with time zone — nullable
  - `last_error` — text — nullable
  - `sent_at` — timestamp with time zone — nullable
  - `created_at` — timestamp with time zone — default: `now()`
  - `provider_message_id` — text — nullable
  - `delivery_status` — text — nullable — check: `delivery_status = ANY (ARRAY['accepted'::text, 'sent'::text, 'delivered'::text, 'read'::text, 'failed'::text, 'delivery_delayed'::text, 'bounced'::text, 'complained'::text, 'suppressed'::text])`
  - `delivery_updated_at` — timestamp with time zone — nullable
  - `delivery_error` — text — nullable
- Outgoing foreign keys:
  - notification_outbox_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.partner_price_ranges`

- Provider-reported rows: 56
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `partner_id` — uuid
  - `minimum_age` — integer
  - `maximum_age` — integer
  - `one_year_price` — numeric — check: `one_year_price >= 0::numeric`
  - `two_year_price` — numeric — check: `two_year_price >= 0::numeric`
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - partner_price_ranges_partner_id_fkey: `partner_id` → public.partners(`id`)

### `public.partner_request_drafts`

- Provider-reported rows: 3
- RLS enabled: yes
- Primary key: `partner_id`
- Columns:
  - `partner_id` — uuid
  - `payload` — jsonb
  - `version` — bigint — default: `1`
  - `updated_at` — timestamp with time zone — default: `now()`
  - `expires_at` — timestamp with time zone — default: `(now() + '7 days'::interval)`
- Outgoing foreign keys:
  - partner_request_drafts_partner_id_fkey: `partner_id` → public.partners(`id`)

### `public.partner_submission_operations`

- Provider-reported rows: 22
- RLS enabled: yes
- Primary key: `partner_id`, `submission_id`
- Columns:
  - `partner_id` — uuid
  - `submission_id` — uuid
  - `actor_id` — uuid
  - `payload` — jsonb
  - `result` — jsonb
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - partner_submission_operations_partner_id_fkey: `partner_id` → public.partners(`id`)

### `public.partners`

- Provider-reported rows: 7
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `code` — text — unique — check: `length(TRIM(BOTH FROM code)) > 0`
  - `company_name` — text — check: `length(TRIM(BOTH FROM company_name)) > 0`
  - `manager_name` — text
  - `email` — text — unique — check: `length(TRIM(BOTH FROM email)) > 0`
  - `whatsapp_country_code` — text
  - `whatsapp_number` — text
  - `is_active` — boolean — default: `true`
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
  - `auth_user_id` — uuid — nullable — unique
  - `preferred_language` — text — default: `'fr'::text` — check: `preferred_language = ANY (ARRAY['fr'::text, 'en'::text, 'tr'::text])`
- Outgoing foreign keys:
  - partners_auth_user_id_fkey: `auth_user_id` → auth.users(`id`)

### `public.payment_decision_operations`

- Provider-reported rows: 147
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid
  - `actor` — uuid
  - `request_id` — uuid
  - `payment_id` — uuid
  - `payload` — jsonb
  - `result` — jsonb
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - payment_decision_operations_request_id_fkey: `request_id` → public.insurance_requests(`id`)
  - payment_decision_operations_payment_id_fkey: `payment_id` → public.payments(`id`)

### `public.payment_reminders`

- Provider-reported rows: 0
- RLS enabled: yes
- Primary key: `request_id`
- Columns:
  - `request_id` — uuid
  - `token` — uuid — default: `gen_random_uuid()`
  - `status` — text — default: `'processing'::text` — check: `status = ANY (ARRAY['processing'::text, 'sent'::text, 'skipped'::text, 'failed'::text])`
  - `created_at` — timestamp with time zone — default: `now()`
  - `finished_at` — timestamp with time zone — nullable
  - `provider_message_id` — text — nullable
- Outgoing foreign keys:
  - payment_reminders_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.payments`

- Provider-reported rows: 155
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `request_id` — uuid — unique
  - `payment_method` — text — check: `payment_method = ANY (ARRAY['bank_transfer'::text, 'card'::text])`
  - `expected_amount` — numeric — check: `expected_amount IS NULL OR expected_amount >= 0::numeric`
  - `status` — text — default: `'waiting'::text` — check: `status = ANY (ARRAY['waiting'::text, 'submitted'::text, 'confirmed'::text, 'rejected'::text])`
  - `submitted_at` — timestamp with time zone — nullable
  - `verified_at` — timestamp with time zone — nullable
  - `verified_by` — uuid — nullable
  - `rejection_reason` — text — nullable
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - payments_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.provinces`

- Provider-reported rows: 81
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — bigint — identity (BY DEFAULT)
  - `external_id` — integer — nullable — unique
  - `name` — text — unique
  - `created_at` — timestamp with time zone — default: `now()`

### `public.request_notes`

- Provider-reported rows: 0
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `request_id` — uuid
  - `user_id` — uuid — nullable
  - `content` — text
  - `created_at` — timestamp with time zone — default: `now()`
  - `updated_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - request_notes_user_id_fkey: `user_id` → auth.users(`id`)
  - request_notes_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.uploaded_documents`

- Provider-reported rows: 712
- RLS enabled: yes
- Primary key: `id`
- Columns:
  - `id` — uuid — default: `gen_random_uuid()`
  - `request_id` — uuid
  - `document_type` — text — check: `document_type = ANY (ARRAY['passport'::text, 'kimlik_front'::text, 'kimlik_back'::text, 'payment_receipt'::text, 'insurance_policy_year_1'::text, 'insurance_policy_year_2'::text])`
  - `storage_path` — text
  - `original_file_name` — text
  - `mime_type` — text
  - `file_size` — bigint — nullable
  - `uploaded_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - uploaded_documents_request_id_fkey: `request_id` → public.insurance_requests(`id`)

### `public.workflow_operations`

- Provider-reported rows: 298
- RLS enabled: yes
- Primary key: `request_id`, `operation_key`
- Columns:
  - `request_id` — uuid
  - `operation_key` — text
  - `actor_id` — uuid — nullable
  - `payload` — jsonb
  - `result` — jsonb
  - `created_at` — timestamp with time zone — default: `now()`
- Outgoing foreign keys:
  - workflow_operations_request_id_fkey: `request_id` → public.insurance_requests(`id`)

## Production migration ledger

| Version | Name |
|---|---|
| 20260924123333 | `retire_nationality_pricing` |
| 20260924125749 | `client_refunds` |
| 20260930135843 | `direct_request_deduplication` |
| 20261101154421 | `payment_reminders` |
| 20261101161641 | `payment_reminder_scheduler_extensions` |
| 20261117133210 | `bulk_partner_price_grid` |
| 20261117135732 | `bulk_prices_reuse_existing_ranges` |
| 20261207131311 | `prevent_duplicate_insurance_requests` |
| 20261207132805 | `weekly_cancelled_request_cleanup` |
| 20261207133129 | `prevent_archived_request_id_reuse` |
| 20261207133441 | `activate_weekly_cancelled_archives` |
| 20261207135551 | `expand_admin_partner_search` |
| 20261209144938 | `notification_delivery_tracking` |
| 20261209163603 | `manual_policy_notification` |
| 20261211222442 | `if_document_copy_cleanup_guarded` |
| 20261211223127 | `extend_verified_temporary_copy_cleanup_to_policy_pdfs` |

## Migration design implications

- Keep this metadata baseline as an audit artifact. Do not treat provider row counts as a final source manifest.
- Reconcile production migration names and semantics against repository SQL before writing business D1 migrations; filenames and production ledger versions are not identical.
- Preserve all existing business invariants explicitly in D1/Worker transactions: unique request-period fingerprinting, payment/request one-to-one relationship, policy year uniqueness, immutable refund history, document lifecycle/cleanup leases, notification outbox idempotency, archive references, partner submissions, and accounting cost capture.
- D1 does not inherit PostgreSQL RLS. Every Worker route needs explicit authentication, role/ownership checks, and audit logging before any business data route is exposed.
- Never commit customer records, auth credentials, storage object keys, document content, access tokens, or session material.
