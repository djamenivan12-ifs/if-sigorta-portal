# Migration-history parity review

Date: 2026-12-24  
Production baseline commit: `4749d6167250fa1f7e48794e11a9f8bee661ea55`  
Audit branch: `migration/cloudflare-d1-audit`

## What was inspected

The production branch contains 25 files under `supabase/migrations/`. The available set begins with targeted integrity migrations, not a complete canonical initial schema for every live table. Selected migrations were read for storage retention, duplicate-request protection, archived-ID protection, client refunds, accounting integrity, and payment reminders.

This is a source-history review, not an execution of the migrations. No SQL was applied.

## Important behaviors that must survive the port

### Document preparation and retention

`202609170008_storage_retention.sql` establishes a preparation state machine (`prepared`, `adopted`, `deleting`, `deleted`), path validation, request binding, row locking during adoption, and a cleanup claim that excludes paths still referenced by `uploaded_documents` or `insurance_policies`. The worker claims a limited batch and uses leases to recover stuck deletion claims. The migration also adds storage-path indexes.

Migration implication: R2 retention must keep the same reference checks, lease/retry semantics, path validation, and two-phase deletion discipline. This migration does **not** authorize deleting already-adopted client documents that remain referenced in the main document tables.

### Duplicate insurance requests

`20261207130238_prevent_duplicate_insurance_requests.sql` uses normalized passport and kimlik indexes and a shared lookup routine. It excludes cancelled requests, compares insurance duration and the appropriate date field, and serializes identity checks with PostgreSQL advisory transaction locks. The direct flow protects existing dossier information by checking the stored WhatsApp contact before returning tracking details. The partner flow checks partner identity, submission replay, and ownership of an existing dossier.

Migration implication: a D1 implementation must use transaction-safe uniqueness/idempotency strategy and actor-scoped responses. A plain “SELECT then INSERT” without a conflict strategy is not sufficient under concurrent submissions.

### Archived request ID protection

`20261207133033_prevent_archived_request_id_reuse.sql` rejects inserting or updating a request whose ID already exists in `cancelled_request_archives`.

Migration implication: preserve this invariant in the same D1 write transaction as request creation/update; test retries and ID reuse explicitly.

### Refund ledger

`20260924124540_client_refunds.sql` defines positive two-decimal refund amounts, links refunds to a confirmed payment and request, serializes refund calculations by locking the payment row, prevents total active refunds from exceeding the collected amount, and allows only a documented first void rather than deletion or arbitrary edits. It also restricts proof files to a private bucket.

Migration implication: maintain a permanent auditable refund ledger and serialize concurrent partial refunds. Do not implement refunds as ordinary editable payment rows or allow deleting refund history.

### Accounting integrity

`202609130001_accounting_integrity.sql` performs preflight checks rather than silently repairing historical data, enforces normalized company-name uniqueness, rejects overlapping active rate bands using a PostgreSQL exclusion constraint, retains prior rate values through a trigger, and uses operation IDs for idempotent writes. The write routine also uses a transaction-scoped advisory lock and optimistic versions.

Migration implication: translate the invariants, not the PostgreSQL syntax. D1 needs a reviewed transaction/conflict design for rate overlap, idempotency, and version checks.

### Payment reminders

`20261101154112_payment_reminders.sql` restricts reminder tracking to the service role, waits at least 15 minutes, excludes requests with a payment or uploaded payment receipt, limits the claim batch, and uses row locking with `SKIP LOCKED`. The partner language defaults to French and is constrained to `fr`, `en`, or `tr`.

Migration implication: a Cloudflare scheduled worker needs an equivalent atomic claim/lease and idempotent delivery model. The live Supabase cron job for reminders was found inactive in the separate runtime inventory, so code presence must not be mistaken for an active scheduled delivery path.

## Migration history is not the live schema

The live database currently reports 44 public base tables, while the repository has 25 targeted migration files and no complete canonical initial schema in that migration directory. Some live tables/functions may predate the tracked files, be created through dashboard operations, or have been changed outside the current history; this audit has not proven which explanation applies.

Therefore:
- use the live schema as the current structural source of truth for mapping;
- use tracked migrations as evidence of intended business invariants;
- reconcile both before creating D1 schema/migration files;
- never blindly replay all current SQL migrations against a new database without checking dependencies, extension requirements, and preconditions.

## Recommended next technical step

Build a parity matrix with one row per live table, trigger, routine, index, and scheduled job, linking:
1. current live definition;
2. repository migration/source location if found;
3. current application call sites;
4. D1/R2 replacement;
5. required regression tests;
6. cutover/rollback owner and status.

Prioritize the request/payment/accounting/refund and document/archive workflows before UI-only tables.

## Safety

All checks were read-only. No production data, storage objects, policies, indexes, or scheduled jobs were changed. No deployment or migration was run.
