# Production Supabase read-only inventory — 2026-12-26

## Safety and scope

This inventory was collected through Supabase's project metadata/read-only listing tools. No production data was modified. No client, passport, Kimlik, phone, payment, or document contents were queried. This is metadata and row-count inventory, not a backup or export.

Production project identified by the connected Supabase account:
- Project name: `if-sigorta-portal`
- Project ref: `ozsvvvuoxberghwhcect`
- PostgreSQL: 17.6.1.155
- Region: `ap-northeast-1`
- Status reported by provider: `ACTIVE_HEALTHY`

## Current public schema table inventory

The tool reports RLS enabled on every table listed below. Row counts are approximate provider metadata and should be re-queried immediately before migration.

| Table | Reported rows |
|---|---:|
| provinces | 81 |
| districts | 973 |
| neighborhoods | 32,068 |
| clients | 175 |
| insurance_requests | 156 |
| uploaded_documents | 712 |
| payments | 155 |
| insurance_policies | 189 |
| insurance_prices | 8 |
| activity_logs | 1,368 |
| request_notes | 0 |
| client_notes | 0 |
| insurance_renewals | 131 |
| agent_profiles | 2 |
| insurance_price_ranges | 8 |
| bank_settings | 1 |
| contact_settings | 2 |
| api_rate_limits | 1,415 |
| partners | 7 |
| partner_price_ranges | 56 |
| insurance_companies | 2 |
| insurance_cost_rates | 32 |
| insurance_company_deposits | 58 |
| insurance_cost_rate_history | 78 |
| accounting_operations | 70 |
| insurance_company_withdrawals | 10 |
| insurance_nationality_rates | 5 |
| insurer_request_events | 841 |
| accounting_capture_metadata | 1 |
| payment_decision_operations | 147 |
| workflow_operations | 298 |
| notification_outbox | 297 |
| partner_submission_operations | 22 |
| partner_request_drafts | 3 |
| bank_settings_history | 0 |
| document_preparations | 1,337 |
| client_refunds | 0 |
| payment_reminders | 0 |
| cancelled_request_archives | 30 |
| cancelled_archive_files | 73 |
| cancelled_archive_queue | 1 |
| cancelled_archive_tokens | 1 |
| if_document_copy_cleanup_tokens | 610 |
| if_document_copy_cleanup_log | 584 |

**Total:** 44 public tables; reported rows across these tables: 42,205. This sum is only a rough volume indicator; it is not a consistent transactional snapshot and does not include Auth or Storage objects.

## Migration history recorded in production

The connected production project reports these 16 migration records:

| Version | Name |
|---|---|
| 20260924123333 | retire_nationality_pricing |
| 20260924125749 | client_refunds |
| 20260930135843 | direct_request_deduplication |
| 20261101154421 | payment_reminders |
| 20261101161641 | payment_reminder_scheduler_extensions |
| 20261117133210 | bulk_partner_price_grid |
| 20261117135732 | bulk_prices_reuse_existing_ranges |
| 20261207131311 | prevent_duplicate_insurance_requests |
| 20261207132805 | weekly_cancelled_request_cleanup |
| 20261207133129 | prevent_archived_request_id_reuse |
| 20261207133441 | activate_weekly_cancelled_archives |
| 20261207135551 | expand_admin_partner_search |
| 20261209144938 | notification_delivery_tracking |
| 20261209163603 | manual_policy_notification |
| 20261211222442 | if_document_copy_cleanup_guarded |
| 20261211223127 | extend_verified_temporary_copy_cleanup_to_policy_pdfs |

## Important discrepancies and limits

1. The repository's source migration filenames/versions do not exactly match the migration history returned by the production project. Some are likely equivalent migrations with different generated timestamps, and production has two cleanup migrations not included in the earlier 25-file inventory. This must be reconciled by migration name/content, not by assuming filenames match.
2. The tracked repository inventory previously listed 25 migration files, while the production migration ledger reports 16. The repository may include migrations that were not applied to this production project, or the source and production histories may have drifted. No conclusion about drift is final until contents are compared.
3. The metadata tool reports 44 public tables, including reference tables for Turkish provinces/districts/neighborhoods and operational cleanup ledgers. The complete schema export, constraints/indexes/functions/triggers/policies and applied migration reconciliation are still required.
4. RLS enabled is not equivalent to verified policy correctness. Policy definitions and Auth role linkage must be audited separately.
5. This is not a data export. Do not use these counts alone to begin destructive changes or to certify migration completeness.
6. No D1 schema or production setting was changed by this inventory step.

## Next verification tasks

- Compare production migration records against the repository migration files by SQL semantics.
- Read schema metadata for columns, PKs, FKs, indexes, checks, triggers, functions and RLS policies without selecting business-row contents.
- Inventory Supabase Auth users/roles and Storage object keys separately; do not export credentials or document bytes into Git.
- Repeat row counts and compare manifests at the actual migration window.
- Use a separate staging D1 database and R2 bucket for rehearsal before any cutover.
