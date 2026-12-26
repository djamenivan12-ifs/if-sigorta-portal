# Production authorization and database-behavior inventory — 2026-12-27

## Scope

Read-only catalog queries against the connected production Supabase project. No business rows, user identities, document contents, secrets, or Storage object bodies were read. No production data or settings were changed.

This inventory is a parity checklist for the Cloudflare Worker/D1 migration, not a substitute for application-level route review or an export/backup.

## Live catalog snapshot

| Item | Observed |
|---|---:|
| Public tables with RLS enabled | 44 / 44 |
| Public RLS policies | 22 |
| Public indexes | 115 |
| Non-internal public triggers | 10 |
| Public-schema functions | 253 |
| Non-core extensions | 8 |

These counts are a point-in-time catalog observation and can change. They are not a transactionally consistent migration snapshot.

## Authorization policies

The 22 public policies are grouped as follows:

| Policy command | Roles | Count | Migration implication |
|---|---|---:|---|
| ALL | service_role | 17 | Server-side trusted operations; replace with Worker authorization and service-only database access. |
| SELECT | anon, authenticated | 4 | Public catalogue reads must be explicitly allowlisted and return only intended fields. |
| SELECT | authenticated | 1 | agent_profiles self-read requires identity ownership parity. |

RLS being enabled on all 44 tables does not mean all tables have a policy. Most business tables have no direct public/authenticated policy and are operated through trusted server paths. D1 has no PostgreSQL RLS equivalent: every new Worker route must authenticate, authorize role and ownership, validate state transitions, and keep sensitive writes server-side before it is exposed.

## Trigger behavior that must not be lost

| Table | Trigger | Required behavior to preserve |
|---|---|---|
| client_refunds | guard_client_refund_history | Prevents ordinary refund-history deletion/edits; only a documented first void is allowed, with a narrow archive path. |
| insurance_companies | insurer_business_code_immutable | Prevents changing an assigned business code. |
| insurance_cost_rates | accounting_rate_history | Captures changes to insurance-cost rate history. |
| insurance_nationality_rates | nationality_rate_immutable | Prevents changes/deletes to established nationality rates. |
| insurance_policies | adopt_prepared_policy | Adopts/validates a prepared policy document during write. |
| insurance_requests | capture_insurer_request | Captures insert/update/delete events for insurer-request accounting/history. |
| insurance_requests | enforce_nationality_request_cost | Enforces nationality-based request-cost rules. |
| insurance_requests | prevent_archived_request_id_reuse | Prevents reusing an archived request ID. |
| payments | guard_refunded_payment | Protects key payment fields after refunds have been recorded. |
| uploaded_documents | adopt_prepared_upload | Adopts/validates prepared uploaded-document metadata. |

The Cloudflare implementation should express these as explicit transactional service functions and constraints where possible, backed by regression tests. Do not rely on UI-only validation.

## Extension dependencies

Observed non-core extensions: btree_gist, pg_cron, pg_net, pg_stat_statements, pgcrypto, supabase_vault, unaccent, and uuid-ossp.

They are not portable as-is to Workers/D1. In particular, exclusion/range constraints using btree_gist, scheduled jobs using pg_cron, HTTP dispatch using pg_net, and PostgreSQL crypto/UUID functions require deliberate replacement or verification. The existing accounting rate grids use GiST range logic; a naive SQLite unique index will not preserve its no-overlap behavior.

## Migration blockers / decisions

1. Do not generate business D1 migrations solely from the 44-table metadata file. The inventory lacks all SQL semantics, trigger bodies, and route authorization behavior.
2. Recover the SQL definitions of the three production-ledger migrations missing from tracked migration filenames, and compare the 12 tracked-but-unlisted migrations against live effects.
3. Build an explicit route/role/ownership matrix for direct clients, partners, agents, and administrators before implementing business writes.
4. Translate refund/payment/policy/document/request lifecycle rules into transactional Worker operations plus D1 constraints and tests.
5. Replace cron/net workflows with Cloudflare scheduled/queue/outbox workflows only after idempotency, retries, leases, and failure recovery are tested.
6. Design a SQLite-compatible no-overlap constraint for active age/duration/effective-date pricing grids and nationality-specific rates.
7. Keep the preview deployment gate closed until actual preview D1/R2 resources are provisioned and verified.

## Safety status

No Cloudflare resource provisioning, production writes, destructive cleanup, scheduled-job changes, secret reads, deployment, DNS changes, data export, or cutover occurred.
