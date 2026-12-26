# Source migration coverage review — 2026-12-27

## Purpose and limits

This review covers the 25 SQL files currently present under `supabase/migrations` on `develop`. It classifies what each file contributes to the Cloudflare port. It does **not** claim that the current source tree is identical to the SQL definitions installed in production; the deployed migration ledger contains 16 entries and has unresolved name/time mismatches. Source file presence alone is not proof of production application.

## Source migration inventory

| Source migration | Important behavior to preserve in Worker/D1 | Port status |
|---|---|---|
| `202609130001_accounting_integrity.sql` | Accounting operation replay, immutable prior-rate history, insurer rate overlap prevention, normalized unique insurer names and accounting actor context. | Contract reviewed; no executable D1 port |
| `202609170001_withdrawals_skyline.sql` | Skyline nationality rates and quote snapshots, withdrawals, immutable rate rows, frozen cost checks. Later retired for new nationality-priced quotes. | Contract reviewed; history/retirement semantics must be retained |
| `202609170002_price_grid_atomic.sql` | Atomic public/partner price-grid save, expected snapshot, ID ownership, valid values, no active age-range overlap. | Contract reviewed; D1 concurrency equivalent pending |
| `202609170003_payment_decisions_atomic.sql` | Admin/assigned-agent authorization, current-state checks, idempotent decision replay, payment/request/activity-log atomicity. | Contract reviewed; no executable D1 port |
| `202609170004_document_workflows_atomic.sql` | Payment receipt validation, workflow idempotency, document adoption and notification outbox. | Contract reviewed; no executable D1 port |
| `202609170005_partner_submission_drafts.sql` | Partner identity validation, submission replay protection, client/request snapshots, versioned expiring drafts. | Contract reviewed; no executable D1 port |
| `202609170006_stable_insurer_history.sql` | Immutable insurer business codes, insurer-request event snapshots, accounting capture metadata. | Contract reviewed; append-only event port pending |
| `202609170007_admin_functional_guards.sql` | Single active bank setting, compare-and-swap against expected values, immutable settings history, renewal action guards. | Contract reviewed; no executable D1 port |
| `202609170008_storage_retention.sql` | Temporary copy preparation/adoption, path ownership, expiry, leased cleanup batches and protection of referenced documents. | Contract reviewed; separate from post-policy retention |
| `202609170009_admin_requests_pagination.sql` | Server-side admin/agent scope, filtering, Turkish/diacritic-insensitive search, pagination. | Contract reviewed; Worker query parity pending |
| `202609170010_assignment_outbox.sql` | Admin-only assignment, expected-assignee concurrency check, audit log and assignment email outbox event. | Contract reviewed; no executable D1 port |
| `202609240001_retire_nationality_pricing.sql` | Stops new nationality pricing while preserving already frozen historical quote/cost values. | Contract reviewed; migration ordering matters |
| `20260924124540_client_refunds.sql` | Admin-only refunds, positive bounded money, refund total guards, permanent history, one documented void, idempotent replay. | Contract reviewed; no executable D1 port |
| `20260930135042_direct_request_deduplication.sql` | Normalized submission fingerprint, privacy-conscious replay, request identity normalization. | Contract reviewed; no executable D1 port |
| `20261009115343_business_conflicts_no_retry.sql` | Converts selected final business conflicts away from serialization-retry SQLSTATE while preserving routine properties. | Contract reviewed; Worker error taxonomy required |
| `20261101154112_payment_reminders.sql` | 15-minute waiting-payment eligibility, bounded claims, one reminder claim per request, active-partner and no-payment/no-receipt filters. | Contract reviewed; scheduler remains intentionally inactive |
| `20261117132643_bulk_partner_price_grid.sql` | Bulk replacement of all partner grids against a global revision, including inactive partners/empty grids. | Contract reviewed; transactional D1 port pending |
| `20261117135615_bulk_prices_reuse_existing_ranges.sql` | Reuses matching range IDs to satisfy a non-deferrable unique constraint during bulk price changes. | Contract reviewed; exact uniqueness and update order must be preserved |
| `20261207130238_prevent_duplicate_insurance_requests.sql` | Cross-source duplicate detection by normalized passport/Kimlik + relevant period + duration, with stable lock ordering. | Contract reviewed; concurrency and privacy tests pending |
| `20261207131257_weekly_cancelled_request_cleanup.sql` | Archive snapshot/hash/object verification, queue/lease/retry, archive file inventory, finalization and source deletion guards. | Contract reviewed; archive-before-delete protocol required |
| `20261207132558_activate_weekly_cancelled_archives.sql` | Activates weekly archive queue and 10-minute worker dispatch. | Operational schedule; do not enable until replacement worker and readers are verified |
| `20261207133033_prevent_archived_request_id_reuse.sql` | Blocks reusing an archived request UUID. | Contract reviewed; D1 insert guard required |
| `20261207134708_expand_admin_partner_search.sql` | Expanded server-side admin request search and scoped filters. | Contract reviewed; port final function behavior, not only earlier version |
| `20261209144423_notification_delivery_tracking.sql` | Unique provider message ID, lease-token completion, delivery callback state ordering and idempotency. | Contract reviewed; webhook/outbox tests pending |
| `20261209162550_manual_policy_notification.sql` | Admin/assigned-agent manual WhatsApp claim, policy file availability gates, operation replay, in-flight suppression. | Contract reviewed; Worker/outbox port pending |

## Key ordering and behavior dependencies

1. Treat later migrations as changes to earlier contracts, not independent features: nationality pricing is retired after its introduction; bulk pricing changes how existing range IDs are reused; expanded admin search replaces the earlier function; delivery tracking extends the base outbox.
2. Preserve exact server-side authorization boundaries. The actor/partner must be derived from a verified session and active database mapping, not trusted from client input.
3. Treat source concurrency mechanisms as business semantics. D1 implementations need atomic writes, explicit optimistic revisions, idempotency keys and compare-and-swap leases rather than broad retry loops.
4. Keep money exact (integer minor units or strictly validated decimal strings); preserve refund/void history and immutable insurer cost-rate history.
5. Preserve document and archive safety separately: temporary-upload cleanup, post-policy document retention, and cancelled-request archival are distinct workflows.
6. Do not reactivate payment reminders or cleanup schedules just because their SQL source exists. Production schedule state and replacement-worker readiness must be verified independently.

## Still blocking executable domain migrations

- No complete, consistent source schema/data export is checked into the branch; the existing metadata reports are not a data migration package.
- The deployed 16-entry ledger is not reconciled one-to-one with the 25 source files.
- Three ledger-only migrations require exact deployed SQL: `payment_reminder_scheduler_extensions`, `if_document_copy_cleanup_guarded`, and `extend_verified_temporary_copy_cleanup_to_policy_pdfs`.
- The initial baseline schema and all effective deployed routine/trigger/index/grant definitions must be reconciled before generating a D1 schema that claims full parity.
- No D1 data import, R2 copy, auth migration, end-to-end regression, or cutover has been performed.

## Next autonomous work

Continue with read-only repository inspection and deterministic validation utilities. Do not invent a base schema, use row estimates as imported data, put customer data/secrets into Git, run production writes, deploy Cloudflare, alter DNS, or merge the rebuild into the production branch. Once a verified private export is available, generate the executable schema and reconciliation package from that evidence.
