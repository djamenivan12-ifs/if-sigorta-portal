# Remaining Supabase migration audit

Source: the remaining SQL migration files on `develop`, reviewed 2026-12-26. This records additional source contracts for the Cloudflare rebuild. It is not a D1 schema and does not assert these migrations are all applied in production.

## Contracts confirmed in the remaining SQL

| Source migration | Confirmed objects / behavior | Cloudflare parity requirement |
|---|---|---|
| `202609170001_withdrawals_skyline.sql` | `insurance_company_withdrawals`; historical nationality-rate tables and request cost snapshots; accounting writes share a lock and lock insurer/withdrawal records. Later migration `202609240001_retire_nationality_pricing.sql` replaces the nationality-cost trigger. | Preserve withdrawal audit, insurer linkage, immutable historical rates, and the final effective trigger behavior after later migrations. Do not revive retired nationality-based pricing in new quotes. |
| `202609170005_partner_submission_drafts.sql` | Partner drafts are keyed by partner and versioned; submission operations are idempotent by partner/submission ID; draft save checks expected version and uses a partner-specific lock. | Keep one draft per partner, optimistic version checks, actor/partner scope, and idempotent submission results. Test stale draft saves and concurrent submission IDs. |
| `202609170006_stable_insurer_history.sql` | Immutable insurer business code; append-only insurer/request event history; accounting state snapshot function; query indexes for partner/agent lists. | Keep stable insurer identity separate from display name; preserve historical snapshots and event ordering; rebuild indexes based on actual query patterns. |
| `202609170007_admin_functional_guards.sql` | Version/expected-state bank settings save with history; renewal updates lock request and renewal; paginated partner/admin request functions; Skyline-specific nationality grid guard. | Preserve settings history and stale-write conflicts; enforce renewals and partner pagination scopes server-side. Respect the later retirement of nationality pricing where applicable. |
| `202609170008_storage_retention.sql` | `document_preparations` state table; prepared copies are adopted by document/policy records; cleanup claims batches of up to 20 and finishes by claimed paths. | Keep copy preparation and final adoption as explicit states; verify object existence and ownership; cleanup only after final references and retention rules are rechecked. |
| `202609170009_admin_requests_pagination.sql` and `20261207134708_expand_admin_partner_search.sql` | Search normalization and paginated admin request function; later migration expands partner search behavior. | Implement final search semantics, role scope, stable pagination ordering and query limits. Do not port only the earlier function version. |
| `202609240001_retire_nationality_pricing.sql` | Replaces the nationality request-cost trigger after the prior nationality-rate implementation. | Migration order matters: preserve legacy historical columns but do not apply the retired nationality price as current quote logic. |
| `20261009115343_business_conflicts_no_retry.sql` | Migration changes business-conflict behavior to avoid automatic retry for conflict outcomes. | Map business conflicts to explicit 4xx responses and never blindly retry non-retryable state conflicts. |
| `20261117132643_bulk_partner_price_grid.sql` and `20261117135615_bulk_prices_reuse_existing_ranges.sql` | Snapshot/revision-based bulk partner grid save; later migration changes reuse behavior for existing ranges. | Implement the final revision contract, preserving valid existing rows and history. Test stale revision, overlaps, removed ranges, and no partial writes. |
| `20261207130238_prevent_duplicate_insurance_requests.sql` | Normalized passport/Kimlik indexes; duplicate lookup; advisory-lock deduplication for direct and partner request creation. | Normalize identity inputs server-side; deduplicate by the confirmed business key and insurance period in a transaction; do not expose raw passport/Kimlik in logs or Git. |
| `20261207132558_activate_weekly_cancelled_archives.sql` | Activates the cancelled archive workflow through a follow-on migration. | Reconstruct final migration state and scheduled trigger configuration, not merely the archive table definitions. |
| `20261207133033_prevent_archived_request_id_reuse.sql` | Rejects reusing IDs that exist in the cancelled archive history. | Keep archived request IDs reserved and validate before inserts/ID changes. |
| `20261209162550_manual_policy_notification.sql` | Manual policy notification claims an existing outbox event or creates a controlled claim based on request/actor/operation ID. | Preserve manual-send idempotency, actor attribution, lease ownership, and provider delivery tracking. |

## Migration-order observations

- Some later migrations replace earlier functions or triggers; the final behavior must be derived by applying all migrations in order, not by translating each file in isolation.
- Nationality pricing is explicitly retired for current pricing, although historic data may remain important for audit.
- Partner bulk pricing behavior is amended by a later migration; the last definition is authoritative.
- Duplicate prevention evolved from a submission fingerprint to normalized identity indexes and business-period matching. Tests must follow the final function definitions and route behavior.
- Archive cleanup has multiple activation, ID-retention, queue and token pieces. Do not enable deletion until R2 archive verification and restore tests are complete.

## Still required before a final D1 schema

1. Read all base schema migrations and final definitions for every function/table used by routes.
2. Establish actual production migration history (which files were applied and in what order).
3. Export table definitions, constraints, indexes, enum values, foreign keys and row counts read-only.
4. Reconcile the production Auth users/roles and private Storage objects without putting sensitive data into Git.
5. Translate final business invariants into D1 transactions/conditional updates and tests; explicitly document any changed concurrency semantics.

No D1 domain migration was created in this step because the authoritative production schema and migration history have not yet been verified.
