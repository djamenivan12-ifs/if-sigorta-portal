# Rebuild status

## Implemented in the isolated branch
- Cloudflare Worker entrypoint with `/health` and `/ready`.
- Explicit origin allowlist for CORS (no wildcard credentials).
- Preview-only D1 and R2 binding placeholders.
- Minimal control-plane migration ledger.
- Cutover safety gates and local validation checklist.
- Non-destructive schema fixture contract validator for four checked-in fixtures.
- API route parity checklist with security, data, accounting, notification and IF AUTO acceptance criteria.
- Written inventories for API scope, current auth behavior, D1 domain groups and migration prerequisites.
- Source route inventory generated from the `develop` Git tree: 66 API route files and 25 Supabase migration files listed for systematic parity review.
- Read-only SQL supplement to inventory foreign keys, enum values, extensions, exclusion constraints, sequences and aggregate Auth counts; it is designed to export metadata/counts, not individual customer records.
- Source export runbook covering schema-only export, local/private handling, consistent snapshots, storage reconciliation, and stop conditions before D1 design.
- Local CSV manifest reconciliation utility and tests to compare source/target table row counts, missing tables, and incomplete inventory scopes. The utility rejects malformed row counts and ambiguous `scope_complete` values instead of silently accepting them.
- Worker unit tests for health/readiness, missing bindings, D1/R2 readiness probes, CORS, unknown routes, unsupported methods, and cache headers.
- First-pass source route behavior map for public request creation/tracking, admin status/payment workflow, refunds, and WhatsApp payment reminders; this documents source behavior for parity and does not implement those routes.
- Database migration contract matrix grounded in reviewed PostgreSQL SQL for accounting rate integrity, atomic price grids/payment decisions, document workflows/outbox, assignment, refunds, request deduplication, reminders, cancelled archives, and delivery callbacks.
- Audit of remaining SQL migrations covering partner drafts/versioning, insurer history, withdrawals, storage retention, pagination/search, pricing retirement, bulk price revisions, duplicate prevention and manual policy notifications.
- GitHub Actions workflow to run Worker unit tests with Node.js 24.
- Empty CSV templates for data inventory, storage objects, application/database relationships, authentication inventory, and migration validation evidence; they contain headers only, no production data.

## Validation evidence
- Dedicated GitHub Actions workflow **Cloudflare rebuild worker tests** passed on commit `d628c012adda983fd1c74e5b44305b42397cef8e`: run `51979799781`. The suite now covers D1/R2 readiness probes, unavailable bindings, CORS, 404/405 handling, and security/cache headers.
- Repository-wide **Code checks** passed on commit `d628c012adda983fd1c74e5b44305b42397cef8e`: run `51979799833`.
- Repository-wide **Code checks** passed on the same commit: run 623 (`51975502380`).
- Worker baseline now sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and a restrictive `Permissions-Policy`; tests assert these headers on relevant responses.
- Four checked-in schema fixtures were parsed: 16 represented tables and 170 distinct table/column pairs, with no declared type/format conflicts or required-property omissions in those fixtures. This is partial fixture coverage, not the complete production schema.
- Earlier Worker unit tests passed in run 3, and repository-wide checks passed in runs 593, 597, and 620.
- The Worker entrypoint is intentionally minimal; Cloudflare binding types and deployment still require Worker-specific validation.

## Not implemented yet
- Complete production schema parity or executable domain migrations.
- Verified production migration history and export/reconciliation of source tables, auth users, and storage objects.
- Auth migration and account/password/session compatibility.
- R2 object copy, reconciliation, private signed-download routes, and restore test.
- Public request, tracking, partner, admin, accounting, payments, refunds, notification, and Skyline APIs.
- Production data export/import, reconciliation, preview regression, verification, or DNS/deployment cutover.

## Next blocking input
A complete, verified, read-only export of the source schema and data inventory is still required to build safe D1 migrations. The CSV templates under `cloudflare-rebuild/templates/` are blank inventory forms, not evidence of an export. The authentication manifest must contain aggregate counts and behavior notes only: never put passwords, access/refresh tokens, session cookies, raw customer identifiers, or personal data into GitHub. The SQL supplement has not been executed against production; it is a reviewed query template, not an export result.

## Safety
No production environment, database, storage, credentials, DNS, or deployment was changed. The current site still depends on its existing backend. Do not represent the Cloudflare rebuild as live or complete.

- Added provisional entity/relationship inventory covering request, client, partner, insurer, accounting, payments, pricing, documents/R2, notifications, drafts, refunds, renewal, and archive objects. Explicitly marked missing initial schema baseline and production-export blockers; no executable domain D1 schema generated from guesses.

- Read-only Supabase production metadata inventory completed: 44 public tables and migration ledger of 16 entries; recorded row-count metadata only, no business-row contents. Found migration-version/name differences versus the repository's tracked 25 SQL files, plus two production cleanup migrations not in the earlier list. This is a reconciliation blocker, not proof of data loss or migration drift.
- Added `PRODUCTION-READONLY-INVENTORY-2026-12-26.md`. No production writes, exports of personal data, Cloudflare deployments, DNS changes, or D1 domain schema changes were performed.

- Captured verbose column/type/PK/FK metadata for all 44 production public tables in `PRODUCTION-PUBLIC-SCHEMA-COLUMNS-2026-12-26.md` and generated public TypeScript schema types in `exports/production-public-database.types.md`.
- Recorded active production Edge Functions and Supabase Advisor warnings in `PRODUCTION-SECURITY-AND-RUNTIME-INVENTORY-2026-12-26.md`. Function platform JWT verification is disabled for all three listed functions; code-level guards still need inspection. No production settings changed.

- Completed read-only audit of 22 production public-schema RLS policies, 10 non-internal triggers, and three deployed Edge Functions. Documented public-read versus service-role policies, trigger invariants, guarded document cleanup, cancelled archive verification, and PostgreSQL-only index behavior in `PRODUCTION-RLS-TRIGGERS-EDGE-AUDIT-2026-12-26.md`.
- `if-retention-cleanup` is currently a no-op returning HTTP 410; do not assume the old retention job is running. Two other Edge Functions rely on one-time token RPC checks because platform JWT verification is disabled. Exact RPC/trigger function bodies and Storage policy/object metadata remain to be audited before domain D1 schema implementation.

- Audited deployed SQL definitions for document-copy cleanup token/claim/check/finish RPCs, cancelled archive token/claim/snapshot/finalize RPCs, and key accounting/document/request triggers. Recorded private Storage buckets and metadata-only object counts in `PRODUCTION-RPC-STORAGE-AUDIT-2026-12-26.md`. Storage shows three private buckets, 999 objects across two buckets, and no Storage-schema policies returned; verify actual access paths before R2 port. No production changes.

- Reconciled the 16-entry production Supabase migration ledger against the 25 filenames in the `develop` source inventory. Identified 13 likely name-level counterparts with timestamp differences, three ledger-only entries (scheduler extension and two guarded document-copy cleanup migrations), and 12 source files without direct ledger matches. This is not proof of schema drift or missing functionality; exact SQL/live-definition reconciliation remains required. Report: `PRODUCTION-MIGRATION-LEDGER-RECONCILIATION-2026-12-26.md`. No production changes.

- Inspected live trigger definitions, CHECK/EXCLUDE constraints, key unique/normalized indexes, installed extensions and `cron.job` schedule metadata. Ten public triggers are enabled; PostgreSQL GiST/deferred range constraints need transactional D1 equivalents. Three operational schedules are active (weekly archive queue, 10-minute archive dispatch, 5-minute guarded document cleanup); payment-reminder cron is present but inactive. See `PRODUCTION-CONSTRAINTS-INDEXES-SCHEDULES-AUDIT-2026-12-26.md`. Do not auto-reactivate reminder scheduling. No production changes.

- Audited live definitions and EXECUTE grants for direct-request creation/deduplication, refund recording/voiding, bank-setting compare-and-swap/history, and payment reminder claim/recipient RPCs. Captured key privacy, transaction, idempotency, and role checks in `PRODUCTION-BUSINESS-RPC-AUTH-AUDIT-2026-12-26.md`. The payment-reminder cron remains inactive. Partner price-grid/submission routine names still need discovery. No production changes.

- Audited deployed partner request submission/replay, partner drafts and request paging, admin request scoping, and individual/bulk price-grid save contracts. Recorded authorization, idempotency, optimistic concurrency and D1 overlap-validation requirements in `PRODUCTION-PARTNER-PRICING-WORKFLOWS-AUDIT-2026-12-26.md`. No production writes or deployment.

- Audited insurer cost-rate history, accounting operation replay/locking, insurer deposits and withdrawals, frozen legacy quote-cost enforcement, and nationality-rate immutability. Recorded D1 migration invariants in `PRODUCTION-INSURER-COST-ACCOUNTING-AUDIT-2026-12-26.md`. Next audit target: full payment-state trigger and notification outbox dispatch/retry contracts. No production writes/deployments.

- Audited refund-history and payment-update guards, notification outbox claim/lease/finalization/retry, provider delivery callback ordering, and manual policy WhatsApp notification claims. Documented Worker/D1 requirements in `PRODUCTION-PAYMENT-NOTIFICATION-OUTBOX-AUDIT-2026-12-26.md`. Next: inspect route/API usage in the repository and compare implemented operations with audited database contracts. No production changes.

- Compared current Worker entrypoint and Wrangler preview config with the audited production contracts. Confirmed the Worker is still a health/readiness scaffold with no business APIs or auth/session layer. Documented parity gap and migration blockers in `CLOUDFLARE-WORKER-PARITY-CHECKPOINT-2026-12-26.md`. Next work should establish endpoint-by-endpoint source parity and resolve the private schema/data export prerequisite before D1 domain schema. No deploy or production changes.

- Spot-checked six source routes on `develop`: direct/partner request creation, bulk partner pricing, insurer withdrawals, notification processing, and WhatsApp webhook. Captured security and parity requirements in `SOURCE-ROUTE-SPOT-CHECK-2026-12-26.md`. Next: inspect shared helpers imported by these routes, especially auth, accounting mutation, outbox processing and webhook delivery. No source/production changes or deployments.


- 2026-12-27: Reopened and verified the insurer-cost/accounting audit, payment/notification outbox audit, route spot-check, current Worker skeleton, and source accounting/WhatsApp webhook boundaries. Queried deployed PostgreSQL accounting/outbox routine definitions read-only. New report: `CLOUDFLARE-ACCOUNTING-NOTIFICATION-PARITY-AUDIT-2026-12-27.md` (commit `4ed7d7326d61ddcdc8a85d79e42d1f1f6705827f`). Confirmed critical invariants: actor must come from verified session; accounting operation replay compares actor/action/payload; cost-rate history is append-only; withdrawals validate current and historical balances; outbox leases require exact-token compare-and-swap; provider acceptance is separate from delivery/read; webhook signature must be checked against raw bytes before parsing. Worker still has no domain routes. No production changes or deployment. Next: continue shared-helper/source-route inventory and schema reconciliation; do not invent executable D1 schema while the consistent source export is missing.

- 2026-12-27: Inspected source shared helpers on `develop`: accounting validation/API wrapper, role and partner authentication, notification outbox sender, WhatsApp status callback and HMAC signature helper. Report: `CLOUDFLARE-SOURCE-HELPERS-AUDIT-2026-12-27.md` (commit `22115f32db8b3c8b137e6a222311c05bcfb9526a`). Key portability details: partner identity must be resolved from verified auth; money must avoid float-only balance arithmetic; outbox sends require lease-token completion and provider IDs; WhatsApp Worker webhook should enforce a byte-accurate 1 MiB cap and verify HMAC over raw bytes before parsing. No production writes/provider calls/deployment. Continue with route inventory and migration/schema reconciliation.

- 2026-12-27: Committed Worker CORS hardening (`eff54bd6df40709905a9535cce5bc60183d803e3`): explicitly supplied origins outside `ALLOWED_ORIGINS` now receive 403; requests without Origin remain allowed for server-to-server health checks. Rechecked deployed migration ledger (16 records) and live public table/relationship metadata (44 tables; all RLS enabled). Report: `CLOUDFLARE-WORKER-HARDENING-AND-SCHEMA-RECHECK-2026-12-27.md` (commit `b2b7f21c26837ab60f5d580b64b0968638271b17`). No deployment or production changes. Next: add a Worker-native test harness, then D1 migrations translated from verified metadata and source SQL.

- 2026-12-27: Added Worker-native regression tests at `cloudflare-rebuild/worker/tests/index.test.mjs` for no-Origin health checks, allowlisted CORS, disallowed-origin 403, OPTIONS preflight, and unknown paths (commit `8acdb90a6de690350450baa588cd5ee22bae2777`). Added root command `npm run test:worker` using Node's TypeScript stripping support (commit `c73bdba322dbbe2d0be6ba99031ce1e9eb1538ea`). Tests have been authored but cannot be truthfully marked passing until run in a checkout with the project's configured Node runtime. No deployment or production changes.

## Latest verified CI — 2026-12-27

- Worker test run **52011703219** (run 22) completed successfully on commit `e13fe85e817e2e37d508c56594970621c1b86f9f`. The job's test step passed after the strict-origin regression assertions were aligned and expanded.
- The preceding Worker run **52011487794** (run 20) failed on commit `fb190d0318d3f46570834c114cf8b8fe0633d139`; this was not treated as a passing result. The later run 22 is the current passing Worker suite evidence.
- Repository-wide Code checks run **52011703210** was still in progress when last inspected; do not describe it as passed until its final conclusion is confirmed.
- The Worker suite is still baseline/security coverage only. It does not imply production API parity, complete D1 schema, authentication compatibility, or migration readiness.


- 2026-12-27: Added `D1-BUSINESS-CONSTRAINT-PARITY-MATRIX-2026-12-27.md` (commit `b425632fdaf0ff492af83ccf78e1157be280d0f6`). It converts verified production audit findings into explicit D1/Worker invariants and acceptance tests for request status/deduplication/privacy, payments/refunds, policies/documents/renewals, pricing range concurrency, accounting idempotency, bank-setting compare-and-swap, notification leases, archive/retention, and server-verified authorization. This is deliberately a design/test matrix, not guessed executable schema. It reiterates the required consistent export and migration-ledger reconciliation gates. No production writes, Cloudflare deployment, data import, or DNS changes.


- 2026-12-27: Reviewed source SQL bodies for reminder claims, cancelled archive finalization, temporary document-copy retention, pricing grid concurrency, payment decisions, document workflows/outbox, assignment, insurer withdrawals/rate immutability, and business-conflict SQLSTATE handling. Added `SOURCE-SQL-SEMANTIC-REVIEW-AND-MIGRATION-BLOCKERS-2026-12-27.md` (commit `4978820e608f4e4ea345f66c93d9780b632337f8`). The review separates source-proven contracts from unresolved production-ledger equivalence and records the D1 transaction/security implications. It does not assert live-definition equivalence for ledger-only migrations. No production writes, personal-data export, D1 import, Cloudflare deployment, or DNS changes. Next: continue retrieving exact deployed definitions for the three ledger-only migrations and close the source export/reconciliation gates before executable domain schema work.


- 2026-12-27: Reviewed all 25 source SQL migration files on `develop` and added `SOURCE-MIGRATION-COVERAGE-REVIEW-2026-12-27.md` (commit `14e4510338bb160bab50859d275b00d2d88e367d`). The inventory documents each migration's effective behavior, later migrations that supersede/extend earlier routines, ordering dependencies, and which contracts still need executable D1 equivalents. It explicitly distinguishes source review from proof of production deployment. No production writes, customer-row export, Cloudflare deployment, D1 import, or DNS changes.


- 2026-12-27: Expanded `cloudflare-rebuild/worker/tests/index.test.mjs` from 6 to 15 regression cases. New cases cover readiness requiring both D1/R2, parameter-bound province/district/neighborhood reads, method rejection, missing D1, generic database failure responses, response security headers, and unsafe numeric IDs. Local Node test run on Node v22.16.0 passed 15/15 against the Worker source/test harness; this is local unit evidence, not a Cloudflare runtime or deployed-D1 test. GitHub Actions has not yet returned a run for these API-created commits. No deployment, production writes, or DNS changes.

- 2026-12-27: Compared the live production metadata for `provinces`, `districts`, and `neighborhoods` with D1 migration `0002_address_catalog.sql`. The source schema marks all three `external_id` columns UNIQUE and also marks `provinces.name` UNIQUE; those constraints were missing from the D1 migration. Added the missing uniqueness constraints and a new synthetic migration test suite covering the hierarchy, unique keys, foreign keys, and non-empty names. The seven schema tests passed locally under SQLite. This is schema-level parity evidence only; the real catalog data export and a Cloudflare D1 runtime test remain outstanding. No production changes or deployment.

- 2026-12-27: Extended the read-only address-catalog validator to detect duplicate per-table `external_id` values, malformed non-null external IDs, and duplicate province names before import; nullable external IDs remain allowed, matching the source schema. Added three validator regressions. Combined local harness result: 29/29 tests passed across Worker route/readiness tests, SQLite migration constraints, and pre-import catalog validation. This harness is local SQLite/Node, not Cloudflare D1; GitHub Actions still needs a run on the committed revision before CI can be called green.

- 2026-12-27: Hardened the address-catalog validator's CLI entry-point detection with `pathToFileURL` instead of manually constructing a file URL, avoiding Windows-path parsing issues for local operators. This does not alter validation rules or connect to Cloudflare.

- 2026-12-27: Tightened the address-catalog validator to accept only actual positive safe-integer JSON numbers, rather than coercing strings or booleans into IDs. Added a regression covering string primary/parent IDs and a boolean external ID. The updated commit is `645ac299f77ca44c1902efc6759f9dffb69f9880`; the workflow lookup did not yet return a run for that revision, so CI is pending and no green status is claimed for this latest change.

- 2026-12-27: Hardened the isolated migration control plane: migration-run IDs, source names, and source checksums must be non-empty; optional `details_json` must be valid JSON; the allowed run states and non-negative counters remain enforced. Added tests for these constraints and migration idempotency. Updated the GitHub Actions test command to use Node 24's built-in `node:sqlite` support without an enable flag. A workflow lookup for the latest commit has not yet returned a run; do not treat the latest schema changes as CI-validated. No D1 database was provisioned or modified.

- 2026-12-27: Retrieved the actual GitHub Actions logs for run 45. The Worker suite executed 58 tests: 57 passed; the control-plane schema test file failed to parse because a JSON fixture embedded quotes incorrectly in SQL. Replaced the brittle SQL literal with a parameter-bound `JSON.stringify({ rows: 3 })` fixture. The same review found a validator crash path when a parent catalog array contains a null row; parent-ID extraction now filters malformed rows and two regressions assert that malformed parent/child rows return validation errors rather than throwing. The fixes are committed, but a post-fix Actions run is not yet visible; keep CI status pending until it is rerun and passes.

- 2026-12-27 follow-up: GitHub Actions Worker test run `52021009129` completed successfully on commit `8b567ae12679dae3c00b6c7641c7fb6d5b4aef3b`: **66 tests passed, 0 failed**. This confirms the corrected control-plane fixture and malformed-row validator regressions in Node 24; it is still not a deployed Cloudflare D1/R2 integration test. The separate repository-wide Code checks workflow `52021007998` was still running at the last check.

- 2026-12-27: Added guard tests for `wrangler.toml` to ensure the Worker stays on the preview environment, uses the preview-only R2 bucket, retains the explicit unprovisioned D1 placeholder instead of a guessed ID, and keeps the exact browser-origin allowlist. Added a Worker-local `package.json` declaring ESM and Node >=24 so Node tests can load the TypeScript entrypoint without the prior module-type warning. These latest additions await a fresh CI run; no deployment or D1 provisioning was attempted.

- 2026-12-27 follow-up: Latest Cloudflare Worker CI run `52021101098` passed on commit `e62c98eb6547eecc3e8a1f8570cca7cfa96c2dc4`: **71 tests passed, 0 failed**, including the new preview-configuration guardrails. The nested Worker ESM package also removed the earlier module-type warning from the Worker entrypoint. This remains unit/schema test coverage; it does not establish that the preview D1 database or R2 bucket exists, because their Cloudflare identifiers/credentials are not configured here.

- 2026-12-27 follow-up: Worker CI run `52021176896` passed **75/75 tests** after adding the fail-closed preview-config preflight and its regression suite. The preflight deliberately refuses the current config because the D1 database ID is still a placeholder; it accepts a synthetically valid UUID in tests and rejects production environment/bucket settings and wildcard CORS. This is an intentional safety block, not a migration failure. The separate full-app Code checks run had passed `npm run check`; `npm run build` was still running at the last status query.

- Added a deterministic address-catalog SQL builder for an approved JSON export. It runs the strict validator first, checks the known source row counts (81 provinces, 973 districts, 32,068 neighborhoods), escapes text values, emits insert-only SQL in parent-first order, and refuses to overwrite an existing output file. This prepares a safe import artifact but does not contain or import any real catalog data.
- Added SQLite integration tests for the generated SQL against the actual checked-in D1 schema, including Unicode/apostrophe escaping, invalid parent rejection, and foreign-key checks. Added migration sequence tests that apply all checked-in SQL migrations to a fresh in-memory database, verify numbering is contiguous, reapply them, and run PRAGMA foreign_key_check.
- Expanded Worker catalog route coverage for province/district/neighborhood reads, bound IDs, unsafe IDs, write-method rejection, missing D1, and generic failure responses. The Worker suite passed 93/93 tests in run 52021626426 on commit 5c95a05e5cdf480d6279d52bb71709f5eec655fd. Subsequent package-script and README edits are awaiting their own final CI result.
- Added the root test:worker command's missing CommonJS test glob so local execution matches the dedicated Worker workflow.

- 2026-12-27: Requeried the live production definitions for the temporary document-copy cleanup and payment-reminder routines, and checked their scheduler state read-only. Added `PRODUCTION-CLEANUP-AND-REMINDER-ROUTINE-RECHECK-2026-12-27.md` (commit `21b3787efc14dddf57bf7408f6a0f8df9c3080e2`). Confirmed the guarded copy cleanup dispatch is scheduled every five minutes and active; the payment-reminder HTTP dispatch is scheduled every minute but inactive. Recorded lease/token/path/reference checks and D1/Worker portability requirements. No production writes, object deletion, secret reads, scheduler changes, or Cloudflare deployment.
- Latest repository-wide Code checks for commit `e745ebd8f48063eed13033ecf2fac87a6edbc1ea` are still running at `npm run check`; `npm ci` succeeded, but the workflow has not yet reported final test/build results. Do not mark the full-app checks green until the run completes.

- 2026-12-27: Read-only live catalog recheck for request/payment/refund/policy/document/outbox invariants completed. Added `PRODUCTION-BUSINESS-INVARIANT-RECHECK-2026-12-27.md` (commit `fd43c1f5d7b20cbbc0cdf1a69c83f7e20e0d058b`). Captured production constraints, partial/unique indexes and lifecycle triggers for priority parity work; no business rows or document bytes were read. Confirmed repository-wide Code checks run `52021699628` completed successfully, including `npm run check` and `npm run build`, on commit `e745ebd8f48063eed13033ecf2fac87a6edbc1ea`. The 93/93 Worker result remains tied to its earlier tested commit, not this documentation-only commit.

- 2026-12-27: Hardened preview Worker CORS by changing advertised methods from all common mutation verbs to `GET, OPTIONS`, matching the routes actually implemented at this stage. Added a regression assertion for the preflight response. Commits: `fae2d6c16eb7da6722b934056b3306193aea3a8b` (Worker) and `b4f054c3316e82e5e6acd4c23da3b69671a734ff` (test). Worker workflow run `52022185641` passed on `b4f054c3316e82e5e6acd4c23da3b69671a734ff`; repository-wide Code checks on that commit were still running at the last query.

## Fresh production metadata baseline — 2026-12-27

- Refreshed the connected production Supabase metadata using read-only table and migration listings; no business-row contents were queried and no production settings or data were changed.
- Added `PRODUCTION-SCHEMA-BASELINE-2026-12-27.md`: 44 public tables, 345 columns, primary keys, outgoing foreign keys, check/default metadata where exposed, RLS flags, provider-reported row-count estimates, and the 16-entry production migration ledger.
- Added machine-readable `exports/production-schema-metadata-2026-12-27.json` with the same metadata for deterministic schema review tooling. It contains metadata only, not customer records, auth secrets, storage object keys, or document contents.
- The baseline confirms 44/44 public tables report RLS enabled, but that does not carry over to D1: Worker-side authorization and ownership checks must be designed and tested explicitly.
- The reported counts remain approximate provider metadata, not a consistent snapshot or a migration manifest. Do not use them as cutover evidence.
- The production ledger has 16 entries. Reconcile these by migration name and SQL semantics against the tracked migration files before generating business D1 migrations; do not assume filename/timestamp parity.
- Validation still required: complete source/target count manifest from a consistent snapshot, Auth role/session inventory, Storage object metadata and checksums, full indexes/triggers/functions/policies, a private R2 copy/restore rehearsal, and end-to-end business workflow parity.
- No production writes, Cloudflare resources, DNS, deployments, or cutover actions were performed.

- Added `PRODUCTION-MIGRATION-LEDGER-RECONCILIATION-2026-12-27.md`: the production ledger has 16 entries versus 25 tracked migration files; 13 names overlap, three production-only migrations are not tracked, and 12 tracked migrations are absent from the production ledger. This is an unresolved source-of-truth discrepancy, not proof of data loss or drift. Each migration's live effect must be verified before D1 business schema generation.

- 2026-12-27: Added D1 migration `0007_immutable_rate_history.sql` to make insurer cost-rate history append-only (UPDATE/DELETE rejected), with SQLite regression coverage. Expanded active-rate overlap tests to cover update paths across age bounds, insurer, duration and effective date, plus inactive-rate activation after resolving a conflict. Updated `/ready` to require migration 0007 and synchronized both Worker test harnesses and README. Worker test workflow `52032018827` passed on commit `d21971cee0e45c82e01ff9d55a016b5e92daa514`; repository-wide Code checks for that commit were still running at the time of this entry. These are local/CI SQLite contract tests only: no D1 database was provisioned or modified, and no deployment or production change occurred.
