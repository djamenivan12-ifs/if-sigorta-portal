# Production migration-ledger reconciliation — 2026-12-26

## Scope and evidence

Compared the read-only production migration ledger returned by Supabase with the 25 migration filenames inventoried from the repository's `develop` branch. This is a filename/version reconciliation only; it does not prove which SQL definitions are currently installed, nor does it establish data loss.

Production project ref: `ozsvvvuoxberghwhcect`.
Rebuild branch: `rebuild/cloudflare-first`.

## Production ledger: 16 entries

| Production version | Production name | Source repository match / note |
|---|---|---|
| `20260924123333` | `retire_nationality_pricing` | Likely counterpart: `202609240001_retire_nationality_pricing.sql`; timestamp differs. |
| `20260924125749` | `client_refunds` | Likely counterpart: `20260924124540_client_refunds.sql`; timestamp differs. |
| `20260930135843` | `direct_request_deduplication` | Likely counterpart: `20260930135042_direct_request_deduplication.sql`; timestamp differs. |
| `20261101154421` | `payment_reminders` | Likely counterpart: `20261101154112_payment_reminders.sql`; timestamp differs. |
| `20261101161641` | `payment_reminder_scheduler_extensions` | No filename in the 25-file source inventory. |
| `20261117133210` | `bulk_partner_price_grid` | Likely counterpart: `20261117132643_bulk_partner_price_grid.sql`; timestamp differs. |
| `20261117135732` | `bulk_prices_reuse_existing_ranges` | Likely counterpart: `20261117135615_bulk_prices_reuse_existing_ranges.sql`; timestamp differs. |
| `20261207131311` | `prevent_duplicate_insurance_requests` | Likely counterpart: `20261207130238_prevent_duplicate_insurance_requests.sql`; timestamp differs. |
| `20261207132805` | `weekly_cancelled_request_cleanup` | Likely counterpart: `20261207131257_weekly_cancelled_request_cleanup.sql`; timestamp differs. |
| `20261207133129` | `prevent_archived_request_id_reuse` | Likely counterpart: `20261207133033_prevent_archived_request_id_reuse.sql`; timestamp differs. |
| `20261207133441` | `activate_weekly_cancelled_archives` | Likely counterpart: `20261207132558_activate_weekly_cancelled_archives.sql`; timestamp differs. |
| `20261207135551` | `expand_admin_partner_search` | Likely counterpart: `20261207134708_expand_admin_partner_search.sql`; timestamp differs. |
| `20261209144938` | `notification_delivery_tracking` | Likely counterpart: `20261209144423_notification_delivery_tracking.sql`; timestamp differs. |
| `20261209163603` | `manual_policy_notification` | Likely counterpart: `20261209162550_manual_policy_notification.sql`; timestamp differs. |
| `20261211222442` | `if_document_copy_cleanup_guarded` | No filename in the 25-file source inventory; its deployed behavior is documented in the production RPC/Storage audit. |
| `20261211223127` | `extend_verified_temporary_copy_cleanup_to_policy_pdfs` | No filename in the 25-file source inventory; its deployed behavior is documented in the production RPC/Storage audit. |

The 13 “likely counterpart” mappings are based on names and ordering only. They must be confirmed by comparing full SQL bodies and resulting live definitions before being treated as equivalent.

## Source migrations without a direct production-ledger filename match

The source inventory lists these 12 files with no direct same-name entry in the production ledger:

- `202609130001_accounting_integrity.sql`
- `202609170001_withdrawals_skyline.sql`
- `202609170002_price_grid_atomic.sql`
- `202609170003_payment_decisions_atomic.sql`
- `202609170004_document_workflows_atomic.sql`
- `202609170005_partner_submission_drafts.sql`
- `202609170006_stable_insurer_history.sql`
- `202609170007_admin_functional_guards.sql`
- `202609170008_storage_retention.sql`
- `202609170009_admin_requests_pagination.sql`
- `202609170010_assignment_outbox.sql`
- `20261009115343_business_conflicts_no_retry.sql`

**Important:** absence from this particular ledger is not proof that these definitions are absent in production. They may have been applied before the recorded history, consolidated, applied through another process, or superseded. The only safe conclusion is that the repository file list and production ledger are not directly one-to-one.

## Required reconciliation procedure

1. Fetch the exact SQL contents for all source migrations and compare the 13 probable pairs to production definitions/objects.
2. Inspect live constraints, indexes, triggers, functions, grants and scheduled jobs to establish the *effective* schema, including definitions created by the three ledger-only entries.
3. For the 12 source-only entries, prove each contract against live metadata and read-only function definitions; mark each as present/equivalent, superseded, absent, or unresolved with evidence.
4. Rebuild a canonical ordered migration plan from verified final state—not from timestamps or filenames alone.
5. Only then author executable D1 domain migrations and parity tests.

## Safety status

Read-only metadata only. No customer rows, document bytes, secrets, or authentication tokens were exported. No production database/storage/settings, Cloudflare deployment, or DNS was changed. D1 still has only the control-plane migration, not the domain schema.
