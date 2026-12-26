# Source SQL semantic review and migration blockers — 2026-12-27

## Scope

Reviewed the exact SQL bodies on `develop` for payment reminders, weekly cancelled-request archiving, temporary document-copy retention, business-conflict error semantics, insurer withdrawals/nationality rates, atomic pricing, payment decisions, document workflows/outbox, and request assignment. This is source-code review plus comparison with the previously captured production metadata; it is not a fresh production query and does not prove the exact installed function body for each migration.

## Findings that must shape the D1 port

| Source contract | Verified in source SQL | D1/Worker consequence |
|---|---|---|
| Payment reminders | A reminder claim is unique per request; only waiting-payment requests older than 15 minutes qualify; at most 3 are claimed per call; partner recipients require an active partner; existing payment or receipt excludes a reminder. | Keep reminder delivery disabled until explicitly approved. Implement bounded atomic claims, eligibility checks and idempotent delivery; do not recreate the inactive cron by default. |
| Cancelled archive | Snapshot includes request/client and multiple child tables; finalization rechecks that the dossier is still cancelled and snapshot unchanged, validates SHA-256/path and archive object, and uses short write locks before deleting source rows. | Preserve archive-first, hash verification and atomic finalization. Never delete source records or R2 objects merely because an upload returned success. |
| Temporary document copies | Prepared paths are constrained to pending/final prefixes and request ownership; adoption blocks expired/deleting paths; cleanup claims max 20 and excludes paths referenced by uploaded documents or policies; stale leases can be reclaimed. | Use strict path validation, ownership binding, leases/CAS, exact object checks and a no-delete-on-error rule. This is distinct from the user-facing 48-hour post-policy document retention rule. |
| Business conflicts | Source migration changes selected SQLSTATE `40001` errors to `PT409` because PostgREST retries serialization errors; it preserves function definitions/ACL/security mode while rewriting. | Worker must distinguish retryable transaction conflicts from final business conflicts. Do not blanket-retry all D1 errors. |
| Atomic price grids | Public and partner age ranges use deferred overlap exclusion; save operation locks table, checks expected snapshot, validates submitted IDs and values, then applies a whole grid. | D1 overlap checks must be in the same serialized write transaction as changes; require expected-version/snapshot checks and concurrent-write tests. |
| Payment decisions | Actor role is checked server-side; agent assignment is checked; request/payment are locked and current state/timestamp validated; operation ID replay must match actor and payload; request, payment, activity log and operation result commit together. | Derive actor from verified session, never caller-provided identity. Store money in integer minor units or a validated decimal representation, and commit state/log/idempotency atomically. |
| Document workflow/outbox | Receipt submission validates request ownership, status, file path/MIME/size, prior payment state and replay payload. Outbox uses unique event key, lease state and delivery tracking. | Keep upload adoption and database adoption separate but verifiable; use idempotent event keys and exact lease-token compare-and-swap on completion. |
| Assignment | Only an admin may assign; expected previous assignee is checked; activity is logged and a notification outbox event is added in the same operation. | Enforce role, optimistic concurrency, audit log and outbox enqueue in one transaction. |
| Withdrawals and insurer rates | Withdrawal amounts must be positive, bounded and exactly 2 decimals; cancellation fields must agree. Nationality rates are versioned/immutable and quote cost/price are guarded by triggers. | Use integer minor units, immutable rate snapshots and explicit service-layer validation; do not use floating-point balances or edit historical rates. |

## Migration-ledger reconciliation status

The 16-entry production ledger and 25-file source inventory are still not a one-to-one history. The review confirms that source SQL contains meaningful concurrency/security behavior that cannot safely be reconstructed from filenames. The production ledger has entries for `payment_reminder_scheduler_extensions`, `if_document_copy_cleanup_guarded`, and `extend_verified_temporary_copy_cleanup_to_policy_pdfs` without direct filenames in the earlier source inventory. The latter two are especially important because they extend cleanup protections; their exact deployed definitions must be retrieved from the live database or a trusted deployment artifact before declaring equivalence.

The 12 source files without direct ledger-name matches remain classified **unresolved**, not absent. The 13 likely filename counterparts remain **name-level candidates only** until full definitions and resulting live objects are compared.

## Required next evidence

1. Obtain a consistent, schema-complete and private source export plus current row-count/data manifest; do not put customer values, tokens, credentials, or document bytes in Git.
2. Retrieve exact deployed definitions for the three ledger-only migrations and reconcile all relevant live functions, triggers, constraints, indexes and grants against source SQL.
3. Record each source migration as `present/equivalent`, `superseded`, `absent`, or `unresolved`, with evidence.
4. Build executable D1 domain migrations only from the verified effective schema and a deliberate data conversion plan.
5. Test D1 transaction behavior for overlap checks, idempotency, archive finalization, refund guards, outbox leases and concurrent state transitions in an isolated staging database.

## Safety

This review did not write to Supabase, export customer rows, change DNS, deploy a Worker, or import data into D1/R2. The Worker remains a health/readiness and address-catalog scaffold; this document does not claim feature parity or cutover readiness.
