# Production live-definition audit — constraints, indexes and schedules — 2026-12-26

Read-only PostgreSQL catalog inspection. No customer rows or document contents were read, and no production writes/settings changes were made.

## Trigger state

Ten non-internal public triggers were found and all report enabled state `O` (origin). Their installed definitions were inspected. They enforce:
- refund-history immutability, with only documented first void and archive-controlled deletion;
- immutable established insurer business codes;
- append-only cost-rate history on rate changes;
- immutable historical nationality rate rows;
- adoption/ownership/expiry checks for prepared policy and upload paths;
- request snapshot event capture;
- retired nationality-pricing rejection and frozen insurer-cost invariants;
- prevention of archived request-ID reuse;
- payment field protection when a non-voided refund exists.

These guards must become explicit Worker service-layer validation and D1 transactions; D1 has no equivalent PostgreSQL trigger runtime.

## Constraints and indexes

The live catalog confirms material invariants that need explicit D1 equivalents:
- request status, source/partner consistency, language, duration and date validity;
- payment and refund amount/method/status constraints;
- one payment per request and one renewal per request;
- one policy per request/year;
- one document per request/document type;
- unique partner/submission operation keys, notification event keys, and non-null provider message IDs;
- normalized passport and Kimlik lookup indexes, excluding cancelled requests;
- normalized insurer-name uniqueness and immutable business codes;
- active pricing-range non-overlap constraints for public and partner price grids;
- active insurer-cost range non-overlap using PostgreSQL GiST/range exclusions;
- one active bank setting;
- append-only/idempotency keys for workflow, cleanup, and archive state.

PostgreSQL GiST exclusion constraints and deferred range constraints do not translate directly to SQLite/D1. Equivalent overlap validation must run atomically in the same D1 transaction as the writes; concurrency tests are required. Preserve monetary precision explicitly, rather than assuming SQLite floating point is safe for financial values.

## Scheduled jobs found

| Job | Schedule | Active | Observed command |
|---|---|---:|---|
| Payment reminders | Every minute | No | Calls `https://ifsigorta.com/api/cron/payment-reminders` using a secret from Supabase Vault |
| Queue weekly cancelled archives | Monday 00:00 (database cron timezone) | Yes | `queue_weekly_cancelled_archives()` |
| Dispatch cancelled archives | Every 10 minutes | Yes | `dispatch_cancelled_archives()` |
| Temporary document-copy cleanup | Every 5 minutes | Yes | `if_document_copy_dispatch()` |

The payment reminder cron entry is explicitly **inactive** at the time of inspection; do not claim it currently runs from this job. This does not rule out another scheduler or manual execution. The two archive jobs and document-copy cleanup dispatch are active. A migration plan must make scheduler timezone explicit (application uses Europe/Istanbul in other rules), preserve retry/lease semantics and avoid duplicate dispatches.

## Extensions

Installed extensions include `btree_gist`, `pg_cron`, `pg_net`, `pgcrypto`, `unaccent`, `uuid-ossp`, and Supabase/platform extensions. D1 has no direct equivalent for Postgres range exclusion, `pg_cron`, `pg_net`, or extension functions. Worker Cron Triggers/Queues and JavaScript normalization/hash implementations must be selected and tested deliberately. Do not create active schedules until the new handlers are deployed and idempotency/observability tests pass.

## Important next checks

1. Finish fetching and reviewing the exact definitions and grants for the RPCs that create direct requests, save pricing/settings, record/void refunds, claim reminders, and process partner submissions.
2. Verify whether the inactive payment reminder schedule is intentionally disabled and what operator-facing behavior is expected; do not reactivate it automatically.
3. Build a D1 constraint-parity matrix and tests for range overlap, uniqueness, conditional updates, refund immutability, archive finalization, and concurrent idempotency.
4. Compare installed definitions to source migrations to close the ledger reconciliation blocker.

This is a catalog snapshot, not a production migration or a deployment approval.
