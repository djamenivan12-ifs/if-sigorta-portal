# Test-suite coverage and migration-readiness audit

**Branch:** `migration/cloudflare-d1-audit`  
**Source ref reviewed:** `develop`  
**Method:** static inspection of `package.json`, `tests/regression.test.cjs`, `tests/payment-reminders-api.test.cjs`, and `tests/cancelled-archives.test.cjs`. No commands were executed and no live service was contacted.

## 1. Existing test entry points

The package defines `lint`, `typecheck`, `test`, and a composite `check` script. The composite check runs lint, Next type generation/TypeScript, the regression suite, and SQL/API-oriented suites for accounting, price grids, payment decisions, document workflow, refunds, direct-request deduplication, RPC conflicts, payment reminders, WhatsApp template setup, partner bulk pricing, request-period deduplication, and cancelled archives.

This is a useful starting point, but the script definition is not evidence that the suite currently passes. Test execution and runtime evidence are outstanding.

## 2. Coverage visible in the reviewed tests

### Regression suite
The inspected tests cover:
- calendar date validation, leap days, age calculation and supported age bounds;
- overlapping inclusive price ranges and inactive historical ranges;
- valid/invalid HMAC webhook signatures;
- PDF, PNG and JPEG file signatures, including rejecting HTML renamed as PDF;
- pagination without silent truncation and fail-closed behavior on a failed page;
- normalization of current and legacy WhatsApp activity action names;
- renewal authorization and state-transition conflicts;
- rejecting empty client notes before database access and anonymous access;
- request-session transitions, cancellation credentials and receipt selection.

### Payment-reminder API tests
The inspected API test checks cron authentication, disabled-by-default behavior, skipped reminders after recipient recheck, successful send recording, and a failed send being recorded without an automatic retry.

### Cancelled-archive tests
The inspected tests check accounting-row deduplication during archive reads, refusing to finalize on missing/corrupt files or upload errors, finalizing after download/hash verification, admin authorization before archive reads, preview-only behavior, accounting totals for archived payments/refunds, and retry after a duplicate archive upload error.

## 3. Migration gaps the existing suite should explicitly close

These are recommended test cases based on the source-level invariants audited in the migration documents; they are not claims that the current suite lacks all related coverage. The test names/files were not exhaustively inspected for every case.

| Area | Required test evidence before D1/R2 cutover |
|---|---|
| Duplicate dossiers | Concurrent direct-vs-direct, partner-vs-partner, and direct-vs-partner submissions; passport and Kimlik normalization; cancelled predecessor; period/duration boundaries; same submission UUID with identical and changed payload |
| Legacy RPC privileges | Live ACL inventory; no externally callable legacy creation function that bypasses deduplication; tests for role boundary and endpoint exposure |
| Reminder worker | Stale `processing` recovery; worker crash after provider acceptance but before DB completion; overlapping cron executions; recipient/payment/receipt changes between claim and send |
| Notification outbox | Concurrent claims, lease expiry and stale-token finalization, provider callback ordering, duplicate provider IDs, ambiguous send outcomes, manual-send cooldown and operation replay |
| Storage cleanup | Exact object-key authorization, object referenced by either policy or upload, lease takeover race, crash between R2 deletion and D1 completion, repeated deletion, request mismatch, traversal-like keys |
| Cancelled archives | Concurrent archive claim/finalization, hash mismatch, duplicate object key, partial attachment loss, archived/live overlap and idempotent recovery |
| Accounting and refunds | Concurrent refund caps, voiding and replacement, optimistic concurrency conflict, overlapping rate edits, role tampering, Istanbul date boundaries and archived/live reconciliation |
| Authorization | Direct endpoint access as anonymous, partner, unrelated agent and admin; object-level access for every download/upload/read/write; no reliance on UI hiding |
| R2 document handling | Exact key ownership, metadata size and byte-size checks, PDF/PNG/JPEG signature checks, corrupt/oversized content, wrong request/partner, signed URL expiry and cache behavior |
| D1 transaction behavior | Atomic claim-and-write operations, conditional transitions, uniqueness and foreign-key behavior, idempotent operation ledger, concurrent mutation and rollback semantics |

## 4. D1-specific verification requirements

PostgreSQL-backed SQL tests cannot automatically prove D1 behavior. For the D1 implementation, add tests against the actual SQLite/D1 schema and binding, including:
- transaction boundaries and rollback after intermediate failures;
- concurrent workers using the chosen claim/lease strategy;
- uniqueness and foreign-key enforcement with the deployed PRAGMA configuration;
- timestamp and Istanbul-local date calculations;
- atomicity of operation ledger + business mutation + activity event;
- consistency when R2 succeeds but the D1 write fails, and vice versa.

A passing PGlite/PostgreSQL test is useful for current behavior but does not replace a D1 integration test.

## 5. Release gate and evidence

Before any production cutover, record:
1. commit SHA tested;
2. exact commands and exit codes for lint, typecheck and every test suite;
3. D1 schema migration result on a disposable database;
4. D1 integration/concurrency test results;
5. R2 object verification and recovery test results using non-production fixtures;
6. a source-to-target row-count/reconciliation report without exposing document contents;
7. a tested rollback/fallback plan;
8. privacy/KVKK and data-transfer approval for the selected storage/region.

## 6. Explicit non-actions

No tests were run in this audit step. No D1 database or R2 bucket was provisioned, no credentials were inspected, no production data was changed, and no deployment or migration was performed. The reviewed sources are not sufficient to declare the migration ready for cutover.
