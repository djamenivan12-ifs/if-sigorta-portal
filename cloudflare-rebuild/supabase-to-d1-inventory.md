# Supabase-to-D1 inventory (read-only discovery)

Source baseline: `develop` at `4749d6167250fa1f7e48794e11a9f8bee661ea55`.
This is an inventory only; no production database was changed.

## Confirmed migration files to port and review
- `202609130001_accounting_integrity.sql` — accounting invariants
- `202609170001_withdrawals_skyline.sql` — Skyline insurer withdrawals/history
- `202609170002_price_grid_atomic.sql` — atomic price-grid changes
- `202609170003_payment_decisions_atomic.sql` — payment decision invariants
- `202609170004_document_workflows_atomic.sql` — document workflow
- `202609170005_partner_submission_drafts.sql` — partner drafts
- `202609170006_stable_insurer_history.sql` — insurer history
- `202609170007_admin_functional_guards.sql` — admin guards
- `202609170008_storage_retention.sql` — storage retention
- `202609170009_admin_requests_pagination.sql` — admin request pagination
- `202609170010_assignment_outbox.sql` — assignment outbox
- `202609240001_retire_nationality_pricing.sql` — pricing rule changes
- `20260924124540_client_refunds.sql` — client refunds
- `20260930135042_direct_request_deduplication.sql` — request deduplication
- `20261009115343_business_conflicts_no_retry.sql` — business conflict handling
- `20261101154112_payment_reminders.sql` — payment reminders
- `20261117132643_bulk_partner_price_grid.sql` and `20261117135615_bulk_prices_reuse_existing_ranges.sql` — partner bulk pricing
- `20261207130238_prevent_duplicate_insurance_requests.sql` — duplicate prevention
- `20261207131257_weekly_cancelled_request_cleanup.sql`, `20261207132558_activate_weekly_cancelled_archives.sql`, `20261207133033_prevent_archived_request_id_reuse.sql` — cancelled request archive lifecycle
- `20261207134708_expand_admin_partner_search.sql` — admin/partner search
- `20261209144423_notification_delivery_tracking.sql` — notification delivery tracking
- `20261209162550_manual_policy_notification.sql` — manual policy notification

## Porting rule
Do not mechanically translate PostgreSQL functions/triggers to SQLite/D1. For every function or trigger, identify the business invariant and implement it transactionally in D1/Worker code, with regression tests. SQLite/D1 differences include UUID generation, JSON operators, row locking, trigger/function semantics, date/time, and concurrency control.

## Required inventory before implementation
- All base tables and column types, indexes, foreign keys, unique constraints and RLS policies.
- All SQL RPC/function names and callers in `app/`, `lib/`, `middleware.ts` and route handlers.
- Auth users, role assignments and session model.
- Storage bucket names, path references, retention and object checksums.
- Dashboard/statistics queries and exact baseline values.
- External services: Resend, WhatsApp links/templates, Skyline and IF AUTO worker endpoints.

## Initial implementation order
1. Create a versioned D1 schema for identity, roles, sessions and audit events.
2. Port request/client lifecycle and tracking.
3. Port payments/refunds/accounting and partner price grids with tests.
4. Port documents to private R2 with signed URLs and retention policies.
5. Port notifications and Skyline/IF AUTO integration adapters.
6. Port remaining admin views and dashboard metrics.
7. Remove Supabase SDK/runtime calls only after replacement coverage is complete.
