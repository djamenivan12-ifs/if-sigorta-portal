# IF Sigorta migration audit register and cutover blockers

**Purpose:** master index of the ongoing Supabase-to-Cloudflare D1/R2 audit. This document summarizes audited source areas and remaining evidence gates; it does not declare the migration complete.

**Production baseline recorded by the audit:** `develop` at `4749d6167250fa1f7e48794e11a9f8bee661ea55`  
**Audit branch:** `migration/cloudflare-d1-audit`  
**Pull request:** [#25](https://github.com/djamenivan12-ifs/if-sigorta-portal/pull/25)

## Status vocabulary

- **Source-reviewed:** relevant repository code or SQL was read.
- **Partially verified:** only selected files, catalog samples, or source-level behavior was checked.
- **Open:** requires additional source inspection, a live read-only check, a test, a business/legal decision, or implementation.
- **Blocked for cutover:** do not migrate/switch production until the stated gate is met.

## Audit register

| Domain | Current evidence | Status | Cutover gate |
|---|---|---|---|
| Production baseline and migration history | Targeted migration set versus live schema; history is not a complete initial schema | Partially verified | Export and reconcile all live tables, columns, constraints, indexes, triggers, functions, grants, policies, extensions and scheduled jobs into a canonical schema inventory |
| Auth and role mapping | Server session client, service client, admin/agent/partner roles and selected routes reviewed | Partially verified | Choose whether Supabase Auth stays or identity migrates; document trusted actor/role source and session lifecycle |
| RLS, grants and RPCs | Selected function ACLs and policy inventory reviewed | Partially verified | Full effective ACL/policy/default-privilege report, all function overloads, exposed schemas and route-to-RPC map |
| Legacy request-creation RPCs | Duplicate migration renames original functions and wraps them | Open security verification | Verify ACLs and reachability of renamed legacy functions; explicitly close any unintended bypass before cutover |
| Request creation and deduplication | Passport/Kimlik normalization, period/duration, cancellation exclusion, actor-specific disclosure and partner replay behavior reviewed | Source-reviewed | D1 atomic concurrency strategy and cross-path race tests |
| Request status/payment decision | Wrapper, status transitions and payment-decision contract reviewed | Partially verified | Port complete live RPC semantics, operation ledger, conditional state changes and rollback tests |
| Accounting, pricing and refunds | Accounting integrity, overlap prevention, idempotency, refund caps and immutable history reviewed | Source-reviewed for named migrations | D1 transactional concurrency tests and financial reconciliation against a sanitized snapshot |
| Documents and R2 | Signature/size checks, private paths, temporary preparation, cleanup state machine and download authorization reviewed | Source-reviewed for selected routes | Exact-key ownership/auth checks; R2 lifecycle recovery tests; no copying/deletion until KVKK and region review |
| Cancelled archives | Worker, hash verification, manifest, private access and accounting merge tests reviewed | Source-reviewed for selected files | D1/R2 crash/retry tests and source/target counts plus hash manifest |
| Payment reminders | SQL claim and API worker inspected; one row per request, batch limit and eligibility recheck | Source-reviewed | Decide stale `processing` recovery and ambiguous provider acceptance policy; test overlapping cron and crash recovery |
| Notification outbox and WhatsApp | Claim/finish leases, provider IDs, callback ordering and manual send idempotency reviewed | Source-reviewed for named migrations | Test duplicate/out-of-order callbacks, stale lease completion, duplicate provider IDs and ambiguous send reconciliation |
| Admin search/pagination | Role/assignment scope, stable ordering, Istanbul date boundaries, unaccent and partner search reviewed | Source-reviewed for named migrations | D1 parity for Turkish normalization, pagination, local-day boundaries and agent visibility |
| Security headers and runtime configuration | CSP/security headers and Vercel region config reviewed | Partially verified | Confirm actual production environment, custom domains, callback URLs, secrets and cache rules; region setting alone is not data-residency proof |
| Tests and build | Test commands and selected test bodies reviewed, not executed | Open | Run lint/typecheck/full suite on a pinned commit, then D1/R2 integration and concurrency suites |
| Privacy and legal | Document handling and cross-border concerns identified | Blocked for document cutover | KVKK/legal review of data controller/processor roles, transfer basis, retention, deletion, backup, incident response and target region |
| Operations and rollback | No production cutover or provisioned D1/R2 established by this audit | Open | Disposable environment rehearsal, source freeze/dual-write decision, reconciliation, rollback criteria and owner-approved runbook |

## Highest-priority blockers

1. **No canonical live-schema parity package.** The live database has more objects than the tracked migration history can reconstruct. A new D1 schema must be based on a full read-only export/reconciliation, not simply replaying the current migration directory.
2. **Legacy RPC privilege verification.** The dedup migration renames prior creation functions. The actual live ACLs and any direct API reachability must be checked before assuming the new wrappers are the only entry points.
3. **No D1/R2 behavior proof yet.** PostgreSQL tests and static source review do not prove D1 transaction, concurrency, constraint, timestamp or R2 recovery behavior.
4. **Document transfer is not authorized by expiry alone.** Existing live references and KVKK/region review must be resolved before copy or deletion. Current cleanup-candidate evidence must be rechecked at the time of any future operation.
5. **Reminder recovery semantics need a deliberate decision.** A request-level primary key prevents a second reminder row, but a stuck `processing` record has no automatic reclaim in the reviewed migration. Do not reset or resend blindly after an ambiguous provider timeout.
6. **Cutover and rollback evidence is absent.** No end-to-end rehearsal against a disposable D1/R2 environment has been recorded in this audit.

## Completed documentation on the audit branch

The following documents exist on `migration/cloudflare-d1-audit` (open the folder to review the full set):

- `docs/cloudflare-migration-audit.md`
- `docs/production-readonly-snapshot-2026-12-24.md`
- `docs/storage-quota-recovery-assessment.md`
- `docs/runtime-impact-storage-quota.md`
- `docs/cloudflare-d1-r2-migration-sequence.md`
- `docs/auth-data-access-migration-audit.md`
- `docs/business-rules-migration-audit.md`
- `docs/production-schema-map-for-d1.md`
- `docs/production-constraints-and-runtime-inventory.md`
- `docs/production-authorization-and-fk-index-audit.md`
- `docs/migration-history-parity-review.md`
- `docs/supabase-usage-map.md`
- `docs/supabase-callsite-verification.md`
- `docs/supabase-sensitive-routes-audit.md`
- `docs/supabase-maintenance-archives-notifications-audit.md`
- `docs/supabase-accounting-and-reports-audit.md`
- `docs/dashboard-and-request-transitions-audit.md`
- `docs/payment-refunds-reminders-rpc-parity-audit.md`
- `docs/duplicate-request-and-document-retention-parity-audit.md`
- `docs/payment-reminder-worker-parity-audit.md`
- `docs/cancelled-archive-integrity-and-recovery-audit.md`
- `docs/archive-worker-and-notification-outbox-parity-audit.md`
- `docs/partner-request-and-document-handoff-parity-audit.md`
- `docs/storage-verification-and-temporary-cleanup-parity-audit.md`
- `docs/file-signature-and-payment-reminder-worker-parity-audit.md`
- `docs/duplicate-reminder-cleanup-sql-crosscheck.md`
- `docs/server-privilege-boundary-and-partner-upload-audit.md`
- `docs/auth-role-and-object-verification-parity-audit.md`
- `docs/runtime-security-headers-and-test-parity-audit.md`
- `docs/browser-server-data-access-and-cache-boundary-audit.md`
- `docs/regression-test-inventory-and-migration-verification-boundary.md`
- `docs/postgres-to-d1-storage-dedup-notification-semantics.md`
- `docs/legacy-rpc-entrypoint-and-acl-parity-audit.md`
- `docs/test-coverage-and-d1-migration-readiness-audit.md`

This list is a documentation index, not a claim that every production object has been audited.

## Safety boundary

The audit remains read-only for production. No production data or objects were changed, no D1/R2 infrastructure was provisioned, no migration or deployment was run, and no production switch was performed. All open gates above must be closed and reviewed before any cutover.
