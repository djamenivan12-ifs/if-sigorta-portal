# D1 domain schema plan (not yet executable against production data)

Do not create guessed replacement columns and start importing live rows. The source repository contains incremental hardening migrations but no single canonical initial schema dump. Before the first domain migration, obtain a consistent schema export from the current database and compare it with the route query inventory.

## Domain groups and proposed migration boundaries

### Identity and access
- users/identity mapping: preserve source auth user UUIDs; email normalization must not merge accounts.
- sessions: opaque random token stored as a hash, expiry, revocation timestamp, created-at and last-seen timestamps.
- role assignments: authoritative server-side roles and partner linkage; never accept role from request JSON.
- password-reset tokens: one-time hash, expiry and consumed-at timestamp.

### Customer and insurance workflow
- clients, insurance_requests, uploaded_documents, payments, insurance policies, renewals, notes and request assignment/claim state.
- Preserve request IDs, request codes, creation timestamps, status transitions, source, partner association, identity-document metadata and frozen quote/tariff references.
- Keep duplicate-detection semantics: normalized passport OR valid kimlik, same insurance period and duration, excluding cancelled requests. Existing historical duplicates must be preserved.
- Add indexes only after checking actual D1 query plans and dataset cardinality.

### Partners and insurers
- partners, agents, insurance_companies, insurance_cost_rates, insurer/nationality pricing grids, partner price grids and effective-date history.
- Preserve immutable tariff snapshots and distinguish customer price from actual insurer cost.
- Keep inactive partner accounts blocked at every API entrypoint.

### Financial records
- insurance_company_deposits, insurance_company_withdrawals, payments, client_refunds, accounting_operations and insurance_cost_rate_history.
- Amounts must be represented as integer minor units (for example kuruş) in D1, not floating point. Conversion must be exact to two decimal places.
- Every financial mutation must be transactional and idempotent, record actor and preserve historical/audit rows. Deposits are not expenses; only issued-policy actual costs enter expenses. Refunds must be reconciled against confirmed payments.

### Documents and operational events
- private document metadata, cancelled-request archive metadata, notification outbox/delivery tracking, payment reminder claims, activity/audit log, site settings and saved views.
- R2 objects remain private. Store object key, content type, size, SHA-256, owner/request linkage, created-at, retention eligibility and migration source key in D1.
- Keep notification delivery IDs and retry state so migration does not resend already-sent WhatsApp/email messages.

## D1-specific implementation decisions
- Use TEXT UUIDs for compatibility with existing identifiers.
- Use ISO-8601 UTC timestamps at the storage boundary; convert user-visible times using Europe/Istanbul.
- Use INTEGER for money in minor units, BOOLEAN as INTEGER with CHECK constraints, and TEXT for JSON only where normalized relational columns are not appropriate.
- Add foreign keys and CHECK constraints for status and amounts. Enable foreign keys on each connection/request where supported by the runtime.
- Do not mechanically port PostgreSQL exclusion constraints, advisory locks, PL/pgSQL triggers, RLS or SKIP LOCKED. Recreate invariants using D1 transactions, unique indexes, conditional writes and application authorization; add concurrency tests.
- Use explicit migration IDs and checksums; migrations are forward-only and never drop production data.

## Data import and reconciliation gates
1. Export schema, table counts, primary/foreign keys, indexes, enum/check constraints, RLS policies and RPC signatures.
2. Export a consistent data snapshot to encrypted temporary storage; record export timestamp and checksums.
3. Convert and import into preview D1 in dependency order; preserve all primary IDs and historical timestamps.
4. Compare row counts per table, null counts for critical fields, foreign-key orphans, status distribution, monthly request totals, payment/refund totals and accounting balances.
5. Compare R2 object count/bytes and verify SHA-256 for every copied object; do not make any bucket public.
6. Run workflow tests on a scrubbed dataset and reconcile every mismatch before enabling writes.
7. Keep source read-only and retain a tested rollback path until explicit approval for cutover.

## Current blocker
The repository snapshot alone does not contain enough canonical schema detail to safely author the complete production D1 schema. A schema export and non-production data snapshot are required; guessing columns here would create a second inconsistent database.
