# PostgreSQL-to-D1 compatibility risks

Reviewed source migrations from `develop` on 2026-12-26. This is a design-risk register based on migration source, not a completed schema translation.

## Confirmed source behaviors that must survive the migration

| Source behavior | Evidence in source migration | D1/Workers implementation requirement | Risk if omitted |
|---|---|---|---|
| Accounting rate integrity | `202609130001_accounting_integrity.sql` | Enforce age/duration/amount validation in SQL and service layer; preserve effective dates and history; reject overlapping active rate ranges in a serialized transaction | Incorrect insurer costs or retroactively changed reports |
| Idempotent accounting operations | `202609130001_accounting_integrity.sql` | Store operation ID, actor, action, canonical payload and result; reject reuse with different payload | Duplicate deposits/rates or inconsistent retries |
| Atomic price-grid replacement | `202609170002_price_grid_atomic.sql` | Compare expected snapshot/version; validate all rows; perform all edits as one D1 transaction; prevent overlapping active ranges; do not delete other partners' ranges | Partial grids, stale overwrites or partner data loss |
| Atomic payment decisions | `202609170003_payment_decisions_atomic.sql` | Validate role and assignment scope, lock/re-read request and payment, verify submitted timestamp/status, write both statuses and audit event atomically, persist idempotency result | Double confirmation, unauthorized agent decision, mismatched status |
| Document workflow invariants | `202609170004_document_workflows_atomic.sql` | Map upload preparation/claim/finalization states and object metadata; protect against duplicate or stale completion | Orphaned files or a dossier marked complete without its file |
| Assignment and notification outbox | `202609170010_assignment_outbox.sql` | Atomic claim/lease, deduplicated outbox, retryable delivery and auditable actor | Lost notifications, duplicate messages or double assignment |
| Refund history | `20260924124540_client_refunds.sql` and archive migration | Append-only refund history except documented one-time void; validate refund totals and keep proof objects private | Financial history silently altered |
| Direct request deduplication | `20260930135042_direct_request_deduplication.sql` | Atomic deduplication key and conflict response; use a transaction-safe D1 pattern instead of PostgreSQL advisory locks | Duplicate insurance requests under concurrency |
| Reminder claims | `20261101154112_payment_reminders.sql` | Scheduled Worker selects eligible waiting-payment requests older than 15 minutes, claims bounded batches atomically, and excludes requests with payment/document evidence | Repeated or inappropriate reminders |
| Delivery callbacks | `20261209144423_notification_delivery_tracking.sql` | Verify provider message ID and callback state, apply monotonic delivery-state rules, deduplicate provider IDs, and record relevant activity logs | Older failure callback overwrites a delivered/read state |
| Cancelled archive then cleanup | `20261207131257_weekly_cancelled_request_cleanup.sql` | Create verified archive (SHA-256), index included objects, re-check dossier snapshot, then delete only after archive finalization; preserve financial/archive references | Irrecoverable loss of cancelled dossiers or proofs |

## PostgreSQL constructs requiring redesign

The source migrations use constructs that must not be copied blindly into SQLite/D1:

- `btree_gist`, GiST exclusion constraints and `int4range`/`int8range` overlap enforcement.
- `pg_advisory_xact_lock`, row-level `FOR UPDATE`, `SKIP LOCKED`, and deferred constraints.
- PL/pgSQL functions, triggers, `SECURITY INVOKER`, `search_path`, and grants/RLS policies.
- PostgreSQL `jsonb`, `timestamptz`, UUID generation, schema-qualified objects, and Supabase Storage tables/functions.
- Supabase Auth lookups via `auth.users.raw_app_meta_data->>'role'`.
- Database-triggered HTTP dispatch and scheduled archive/reminder jobs.

Recommended approach: move authorization into a verified Worker identity/session layer; use D1 transactions and conditional updates for concurrency; use explicit integer minor units or validated decimal strings for money; represent timestamps consistently in UTC; implement scheduled jobs with Cloudflare Cron Triggers; and implement private file access through R2 with short-lived authorization checks. Where D1 cannot express an invariant as a constraint, implement a transaction-safe service operation plus concurrent/negative tests.

## Not yet verified

- Full source schema, all foreign keys/indexes, complete auth/session contract, and current production row counts.
- Whether every behavior in each migration is still active in production.
- Actual D1 concurrency behavior under load and R2 archive/restore parity.
- Financial totals and object metadata reconciliation against production.

## Blocking safety rule

Do not create final domain migrations or switch production traffic until the complete source schema/data inventory and auth/storage contracts are exported read-only, reconciled, and reviewed. Never commit customer records, raw identifiers, secrets, passwords, access tokens, or session cookies.
