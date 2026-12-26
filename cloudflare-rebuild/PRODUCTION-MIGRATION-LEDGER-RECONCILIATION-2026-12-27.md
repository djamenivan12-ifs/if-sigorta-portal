# Production migration-ledger reconciliation — 2026-12-27

## Scope

Compared the read-only production migration ledger against the 25 SQL migration filenames tracked under `supabase/migrations/` on branch `develop`. Comparison is by migration **name**, not timestamp, because production-generated version numbers differ from repository filenames. This is a first-pass filename reconciliation, not semantic equivalence proof.

No production SQL was applied and no database rows were changed.

## Summary

- Production migration ledger: **16 entries**
- Repository migration files: **25 files**
- Names present in both lists: **13**
- Production ledger names not found among tracked source migration filenames: **3**
- Tracked source migration names not found in production ledger: **12**

## Present in both production and repository

| Migration name | Repository filename version | Production ledger version |
|---|---:|---:|
| `retire_nationality_pricing` | `202609240001` | `20260924123333` |
| `client_refunds` | `20260924124540` | `20260924125749` |
| `direct_request_deduplication` | `20260930135042` | `20260930135843` |
| `payment_reminders` | `20261101154112` | `20261101154421` |
| `bulk_partner_price_grid` | `20261117132643` | `20261117133210` |
| `bulk_prices_reuse_existing_ranges` | `20261117135615` | `20261117135732` |
| `prevent_duplicate_insurance_requests` | `20261207130238` | `20261207131311` |
| `weekly_cancelled_request_cleanup` | `20261207131257` | `20261207132805` |
| `activate_weekly_cancelled_archives` | `20261207132558` | `20261207133441` |
| `prevent_archived_request_id_reuse` | `20261207133033` | `20261207133129` |
| `expand_admin_partner_search` | `20261207134708` | `20261207135551` |
| `notification_delivery_tracking` | `20261209144423` | `20261209144938` |
| `manual_policy_notification` | `20261209162550` | `20261209163603` |

Version differences above are expected to be generated timestamps, but the SQL contents still need comparison before declaring each migration semantically identical.

## Production ledger names not found in the tracked repository migration filenames

- `payment_reminder_scheduler_extensions` — production version `20261101161641`
- `if_document_copy_cleanup_guarded` — production version `20261211222442`
- `extend_verified_temporary_copy_cleanup_to_policy_pdfs` — production version `20261211223127`

These SQL definitions must be recovered from a trusted source or reconstructed from read-only live definitions and reviewed. Do not fabricate no-op files just to make the ledger appear aligned.

## Tracked repository migrations not found in the production ledger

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

This does **not** prove those migrations were never applied or that production has drifted; their effects may be present through manual SQL, renamed migrations, or a different deployment history. Verify each migration's resulting functions, triggers, indexes, constraints and policies against live metadata/definitions.

## Required follow-up before D1 schema generation

1. Recover/inspect SQL definitions for the three production-only ledger entries.
2. Compare the 13 shared migration names by SQL semantics, not just names.
3. For the 12 repository-only migrations, establish whether each effect exists in live production and identify the source of truth.
4. Inventory live functions, triggers, indexes, partial indexes, policies, extensions and Storage policies; table metadata alone is insufficient.
5. Build D1 business migrations only after these invariants are mapped to transactional Worker operations and covered by tests.

## Safety

This report is metadata-only. It contains no customer records, credentials, document bytes, storage object paths or tokens. No production writes, Cloudflare deployments, DNS changes or cutover actions occurred.
