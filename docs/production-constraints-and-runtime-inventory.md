# Production constraints and runtime inventory

Date: 2026-12-24  
Repository: `djamenivan12-ifs/if-sigorta-portal`  
Audit branch: `migration/cloudflare-d1-audit`  
Production Supabase project: `ozsvvvuoxberghwhcect`

## Scope and safety

This is a read-only metadata snapshot from PostgreSQL system catalogs and information_schema. Queries inspected metadata, not client rows or document contents. No production writes, schema changes, policy changes, storage operations, deployments, or cron changes were performed.

These results describe the live database at query time. They are not a complete schema dump and do not replace a reviewed migration baseline.

## Indexes and constraints

- Public schema: 115 indexes.
- 66 index definitions contain UNIQUE.
- 4 indexes use GiST.
- 15 indexes are partial indexes.
- Important non-B-tree semantics exist and must be deliberately redesigned for D1: expression indexes, partial indexes, and GiST/range-based overlap guards.
- Representative invariants observed include:
  - one active bank setting via a partial unique index;
  - unique insurer business codes and normalized insurer-name uniqueness;
  - unique policy year per request;
  - unique renewal row per request;
  - direct-request recent fingerprint index excluding cancelled requests;
  - normalized passport and kimlik lookup indexes excluding cancelled requests;
  - accounting rate indexes using GiST/range semantics to guard overlapping age/effective-date bands.

D1 does not provide PostgreSQL GiST, range types, or PostgreSQL expression/index behavior in identical form. Port these rules as explicit validated writes, transactions, and appropriate SQLite indexes/unique constraints. Where overlap prevention spans multiple columns or ranges, test concurrent attempts and rollback behavior.

## Triggers observed

Ten public-table trigger definitions were returned:

- `client_refunds.guard_client_refund_history`: BEFORE UPDATE/DELETE.
- `insurance_companies.insurer_business_code_immutable`: BEFORE UPDATE.
- `insurance_cost_rates.accounting_rate_history`: BEFORE UPDATE.
- `insurance_nationality_rates.nationality_rate_immutable`: BEFORE UPDATE/DELETE.
- `insurance_policies.adopt_prepared_policy`: BEFORE INSERT/UPDATE.
- `insurance_requests.capture_insurer_request`: AFTER INSERT/UPDATE/DELETE.
- `insurance_requests.enforce_nationality_request_cost`: BEFORE INSERT/UPDATE.
- `insurance_requests.prevent_archived_request_id_reuse`: BEFORE INSERT/UPDATE.
- `payments.guard_refunded_payment`: BEFORE UPDATE.
- `uploaded_documents.adopt_prepared_upload`: BEFORE INSERT/UPDATE.

These are database-enforced behavior, not incidental implementation details. Before cutover, each trigger must have an explicit equivalent in the application transaction, a D1-supported trigger where suitable, or a documented reason it is no longer needed. In particular, preserve immutable refund history, insurer code immutability, historical pricing snapshots, prepared-document adoption, and archived request ID protection.

## Row-level security and grants: review required

Live metadata reports:
- 44 public base tables have RLS enabled.
- 22 public tables have at least one policy (22 policies in total).
- 22 RLS-enabled tables have no policy rows.
- `information_schema.role_table_grants` returned grants for `anon` and `authenticated` across 24 tables each, and `service_role` across 44 tables. The grant view showed broad privilege types, including DELETE/INSERT/UPDATE and other privileges; this summary alone does not establish whether a given table is reachable through the Data API or whether effective access is possible under RLS.

**Do not interpret “RLS enabled with no policies” alone as proof of exposure.** Before changing architecture, enumerate exact table-level grants, schema usage, exposed schemas, and RPC execute grants; then assess each table against its RLS policies and application access path. Do not carry broad grants into a replacement database by default. In D1, use server-side access and explicit authorization checks; do not expose database credentials to the browser.

## Extensions

Observed installed extensions:
- `btree_gist` 1.7 in `public`
- `pg_cron` 1.6.4
- `pg_net` 0.20.4
- `pg_stat_statements` 1.11
- `pgcrypto` 1.3
- `plpgsql` 1.0
- `supabase_vault` 0.3.1
- `unaccent` 1.1 in `public`
- `uuid-ossp` 1.1

Cloudflare D1 will not provide these PostgreSQL extensions as drop-in equivalents. Identify actual call sites before replacement. Specifically, preserve cryptographic/hash semantics where used, replace unaccent/search normalization intentionally, and move cron/HTTP dispatch to an explicitly operated worker or scheduled trigger only after a separate approved deployment plan.

## Scheduled jobs observed

The live `cron.job` metadata returned these jobs:
- `if-sigorta-payment-reminders`, every minute, **inactive**.
- `if-sigorta-weekly-cancelled-archives`, Monday at 00:00, active.
- `if-sigorta-cancelled-archive-worker`, every 10 minutes, active.
- `if-sigorta-completed-document-copy-cleanup`, every 5 minutes, active.

The payment-reminder job command invokes the production `/api/cron/payment-reminders` endpoint and obtains its bearer secret from Vault. Do not copy secrets into migration docs, logs, client code, or repository files. Other active jobs call database functions for archive queueing/dispatch and completed-document-copy cleanup.

Before replacing `pg_cron`, define ownership, retry/lease semantics, alerting, timezone, idempotency, and an operational disable switch. Preserve archive and retention behavior; do not disable or reschedule the live jobs as part of this audit.

## Views and routines

The information_schema view inventory returned no views in schema `public` at query time. The public function catalog contains numerous application RPCs and PL/pgSQL functions, as well as extension-provided functions; the returned full listing was too large for a safe concise inventory. Key application routines identified in earlier audit include request creation/deduplication, payment decisions, accounting writes/state, notification and reminder claiming, document cleanup claiming/finishing, and cancelled-archive workflows.

Next inventory pass should restrict to functions owned by the application and capture identity arguments, return types, volatility, security-definer status, grants, and source definitions in focused groups. Do not treat a broad unfiltered `pg_proc` listing as an application-only function list.

## Migration implications

1. Preserve invariants before copying data: uniqueness, idempotency, immutable histories, refund limits, pricing history, duplicate-request protection, and archive ID protection.
2. Replace PostgreSQL locking/range semantics with tested D1 transactions and explicit conflict checks; include race/concurrency tests for duplicate submissions, payment decisions, and overlapping price bands.
3. Rebuild authorization deliberately. Treat current grants and the 22 tables without RLS policies as a review queue, not as a ready-made security model.
4. Reimplement scheduled jobs only in a separately reviewed worker/scheduler change. Preserve existing active jobs until replacement parity and rollback are demonstrated.
5. Keep document bytes in the current private storage while the R2 migration remains locked and KVKK/data-residency review is incomplete.
6. Continue read-only inspection until the user explicitly authorizes production recovery or migration actions.

## Limitations

- The metadata audit was not a complete SQL schema export.
- One exploratory query intended to identify foreign keys without matching indexes failed because of a SQL alias error; no changes were made. FK index coverage remains unverified by that query and should be rerun with a corrected catalog query.
- Grant summaries are aggregate counts, not a table-by-table exposure determination.
- No application integration tests, migration rehearsal against a D1 clone, or production behavior changes were performed in this step.
