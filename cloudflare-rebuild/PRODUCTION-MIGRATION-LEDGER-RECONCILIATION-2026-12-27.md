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

## Read-only live-definition follow-up — 2026-12-27

The production ledger was re-read directly. It **does contain** the three entries listed above; their names are absent from the tracked migration filenames, not absent from production. The ledger confirms these production versions:
- `payment_reminder_scheduler_extensions` — `20261101161641`
- `if_document_copy_cleanup_guarded` — `20261211222442`
- `extend_verified_temporary_copy_cleanup_to_policy_pdfs` — `20261211223127`

This follow-up inspected current public function definitions and relevant trigger metadata using read-only catalog queries. It did not query customer request rows or document bytes.

### Payment reminder behavior observed in live definitions

- `claim_payment_reminders(p_since)` only considers requests created on/after the supplied non-null lower bound and at least 15 minutes old, with status `waiting_payment`.
- It excludes requests already present in `payment_reminders`, requires `payment_reminder_recipient(request_id)` to return a recipient, orders oldest-first, claims at most **3** per invocation, and uses `FOR UPDATE SKIP LOCKED` plus `ON CONFLICT DO NOTHING` to reduce concurrent duplicate claims.
- D1/Worker parity must preserve the eligibility conditions, batch cap, idempotency and concurrency behavior. A generic scheduled query without an atomic claim is not equivalent.
- The complete scheduler/dispatch behavior still needs comparison with the tracked source migration and any scheduled invocation configuration; the catalog function alone does not establish that the production schedule is active or healthy.

### Verified temporary-document-copy cleanup behavior observed live

- `if_document_copy_candidates()` only considers a request currently at `policy_available` after the corresponding status transition has been stable for at least **48 hours**.
- Eligible document types include passport, both kimlik sides, payment receipt, and policy year 1/year 2. Policy PDFs additionally require a matching `insurance_policies` row pointing at the target path.
- Candidate paths must be under `pending/` for the source and under the request-ID prefix for the target. Size must be numeric, between 1 and 10,000,000 bytes, and match the target; ETag metadata must match.
- The function excludes sources referenced by uploaded documents, insurance policies, refund proofs, cancelled-archive file indexes, other preparations, partner drafts/submission operations, workflow operations, notification outbox, or the cleanup log.
- Claims are capped at **20** and use row locks with `SKIP LOCKED`. The check requires a matching live candidate and a lease younger than **5 minutes**. Finalization refuses to mark a source removed while its Storage object still exists and records an idempotent cleanup outcome.
- This confirms the policy-PDF extension is represented in the live candidate function. It does not prove that every tracked source migration is semantically identical or that a future R2 implementation may safely delete objects without equivalent reference checks, byte/metadata verification and retry handling.

### Trigger inventory note

The read-only trigger query returned the `adopt_prepared_upload` trigger on `uploaded_documents`, invoking `adopt_prepared_document()`. D1 has no PostgreSQL trigger/RLS compatibility layer by default; equivalent adoption/state transitions must be explicitly implemented and tested in the Worker or transactional D1 layer.

### Updated migration blocker status

The three production-only ledger entries are now partially recovered through live behavior, but their original SQL migration files are still unavailable in the tracked source tree. Before generating the D1 business schema:
1. Recover or reconstruct reviewed migration artifacts from the live definitions and compare against current production catalog behavior.
2. Verify the scheduler invocation for payment reminders separately from its claim function.
3. Port temporary-copy cleanup as a guarded workflow, not a simple age-based object deletion.
4. Compare the source-side SQL and live definitions for all 13 shared names and assess effects of all 12 source-only names.
5. Add acceptance tests for the 15-minute reminder threshold, maximum three claims, concurrent claiming, 48-hour stability, policy PDF reference requirement, size/ETag mismatch, all reference exclusions, stale lease, and idempotent finish.

No production data was modified. No cleanup was run, no Cloudflare resources were deployed, and no DNS or cutover settings were changed.

## Additional live catalog evidence for source-only migrations — 2026-12-27

A second read-only catalog pass checked selected constraints, public function names, non-internal triggers, and RLS policy metadata. It did not read customer/business rows.

### Effects demonstrably present in the current catalog

The following evidence means some source-only migration *effects* are present in production despite their migration filenames not appearing in the ledger. It does **not** prove the tracked SQL file was applied verbatim.

| Source-only migration area | Live catalog evidence | D1 migration implication |
|---|---|---|
| Withdrawals / Skyline | `insurance_company_withdrawals` exists with positive bounded two-decimal amount, reason/reference length, cancellation actor/timestamp pairing, and insurer foreign key constraints. | Preserve amount precision/range, cancellation invariants and insurer relationship. |
| Atomic price grids | `insurance_price_ranges_active_no_overlap` and `partner_price_ranges_active_no_overlap` are deferrable exclusion constraints; live functions include `save_all_partner_price_grids`, `save_price_grid`, and `price_grid_snapshot`. | SQLite/D1 cannot copy PostgreSQL exclusion constraints directly; implement overlapping-range validation and revision/conflict handling inside a transaction, with explicit concurrent-write tests. |
| Payment/refund integrity | `guard_client_refund_history` and `guard_refunded_payment` triggers exist; refund-related tables and constraints are present. | Preserve refund history and block invalid mutation paths in transactional Worker code; don't assume FK/check constraints alone cover these triggers. |
| Stable insurer/accounting history | `accounting_rate_history` trigger on `insurance_cost_rates`; `insurer_business_code_immutable` on `insurance_companies`; `nationality_rate_immutable` on `insurance_nationality_rates`; accounting functions include `accounting_write`, `accounting_write_base`, and `accounting_state_at`. | Port immutable snapshots and accounting-history behavior explicitly; do not replace with mutable joins to current rates. |
| Request event history / archive protection | `capture_insurer_request`, `enforce_nationality_request_cost`, and `prevent_archived_request_id_reuse` triggers are present. | D1 needs explicit event capture, cost snapshot validation, and archived-ID reuse prevention in the same transaction as the associated write. |
| Document adoption | `adopt_prepared_upload` on `uploaded_documents` and `adopt_prepared_policy` on `insurance_policies` both invoke `adopt_prepared_document()`. | Port adoption of prepared storage objects and database metadata atomically; add tests for missing, mismatched, or reused preparations. |
| Reminder idempotency | `payment_reminders` has a unique primary key on `request_id`. | Keep one reminder record per request; this complements, but does not replace, the atomic claim/locking logic. |

### Authorization inventory reminder

The current public RLS policy metadata includes server-only policies for reminder, cleanup-token/log, document-preparation, archive, refund, workflow, submission and payment-decision tables, plus explicitly public read policies for address catalogues and active insurance prices. These policies are not automatically carried over to D1. Before adding any customer/business endpoint, the Worker must authenticate the caller and enforce role, partner ownership, row scope and action permissions itself; private tables must not become reachable merely because a Worker has a database binding.

### What remains unproven

- Catalog presence does not prove which migration introduced each object, whether the tracked source SQL exactly matches the deployed definition, or whether a scheduled job is currently running.
- The catalog pass is a targeted sample, not a complete semantic diff of all 12 source-only migrations or all 253 public functions.
- Production is still the source of truth for live behavior until the full reconciliation is completed. Do not apply source-only SQL to production as a way to align the ledger.

### Immediate implementation order

1. Convert live trigger invariants into explicit transactional D1/Worker acceptance tests.
2. Implement price-grid overlap and revision-conflict protection without relying on PostgreSQL-only exclusion constraints.
3. Implement refund/accounting invariants and immutable rate snapshots before exposing accounting writes.
4. Enforce authorization in every business route before data access.
5. Keep deployment and migration gates closed until preview D1/R2 resources are provisioned and these tests pass.
