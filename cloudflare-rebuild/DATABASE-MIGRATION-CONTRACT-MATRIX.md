# Database migration contract matrix

Reviewed against the SQL migration files on `develop` on 2026-12-26. This is a source-derived contract for the rebuild branch; it is not a D1 schema and no migration has been applied.

## High-risk transactional contracts

| Source migration / operation | Source guarantees confirmed in SQL | Required Cloudflare/D1 design |
|---|---|---|
| `202609130001_accounting_integrity.sql` — `accounting_write` | Validates rate values; prevents overlapping active age ranges using a PostgreSQL GiST exclusion constraint; uses an accounting lock; locks insurer/rate rows; maintains rate history. | Serialize writes to a given rate scope; validate ranges before write; use conditional writes/transactional overlap checks; preserve immutable history and idempotency keys. Test simultaneous overlapping writes. |
| `202609170002_price_grid_atomic.sql` — `price_grid_snapshot`, `save_price_grid` | Snapshot/expected-state contract; atomic grid save; exclusion constraints on active insurer and partner price ranges. | Require expected snapshot/version; validate entire submitted grid; perform the replacement atomically; reject stale snapshot and overlaps. Do not partially save a bulk edit. |
| `202609170003_payment_decisions_atomic.sql` — `decide_payment` | Operation idempotency; locks dossier and payment; uses an operation-specific advisory lock; updates related payment/request decision as one transaction. | Unique operation ID and canonical payload hash; transaction plus conditional status updates; reject same operation ID with different payload; test concurrent confirm/reject. |
| `202609170004_document_workflows_atomic.sql` — `submit_payment_receipt`, `adopt_insurance_policies`, notification functions | Workflow operation ledger and notification outbox; locks request/payment; claims limited batches; retries bounded by attempts; lease token used to finish work. | Model preparation/claim/finalization explicitly; keep R2 metadata and DB state consistent; implement outbox leases and token-guarded completion. Never mark a document complete before object verification. |
| `202609170010_assignment_outbox.sql` — `assign_request` | Locks the request row while assigning. | Conditional update on expected prior assignee/status inside a transaction; return conflict if state changed. |
| `20260924124540_client_refunds.sql` — `record_client_refund`, `void_client_refund` | Locks payment/refund rows; protects refund history with triggers; validates refund/payment state; stores proof path; reversal is explicit. | Keep refund ledger append-only except controlled voiding; lock/conditionally update payment; ensure cumulative refund never exceeds confirmed paid amount; keep proof private and audit every void. |
| `20260930135042_direct_request_deduplication.sql` — `create_direct_request` | Builds a submission fingerprint and uses an advisory lock; finds/reuses an existing matching request under row lock. | Derive a canonical fingerprint server-side; enforce a transaction-safe duplicate check; return the existing dossier on duplicate; stress-test concurrent same-client/same-period submissions. |
| `20261101154112_payment_reminders.sql` — `claim_payment_reminders`, `payment_reminder_recipient` | Claims only a bounded batch using row locks and `SKIP LOCKED`; re-checks recipient eligibility; stores claim state. | Scheduled Worker + atomic lease/claim; re-read current status and payment evidence before WhatsApp call; do not automatically resend ambiguous deliveries. |
| `20261207131257_weekly_cancelled_request_cleanup.sql` — archive functions | Archive snapshot/files/queue/token tables; archive finalization; queue claims with leases; cleanup deletes business rows only after archive flow. | R2 archive must include a verified snapshot and object manifest/checksums; finalize only after verification; cleanup only after finalized archive and re-check; build restore test before enabling cleanup. |
| `20261209144423_notification_delivery_tracking.sql` — `finish_notification_result`, `record_notification_delivery`, `retry_notification` | Uses lease token/provider message ID and locks matching outbox event; delivery status updates are tied to the claimed event. | Verify webhook authenticity; deduplicate provider IDs; only update matching lease/message; make delivery state monotonic so a late callback cannot downgrade a delivered/read state. |

## Other source migration families to inspect before final schema

- Partner submission drafts and idempotent submission operations.
- Stable insurer history and insurance withdrawal/accounting records.
- Admin functional guards and assignment scope.
- Storage retention and document-preparation cleanup.
- Admin request pagination/search.
- Nationality pricing retirement and bulk partner price-range reuse.
- Duplicate insurance-request prevention, cancelled archive identity retention, and manual policy notifications.

## Implementation order (preview only)

1. **Foundation:** D1 schema inventory from the complete source export; foreign keys/indexes; identity and role mapping; private R2 object model.
2. **Transactional primitives:** operation ledger, expected-state/version checks, safe request deduplication, atomic payment decisions, price-grid save.
3. **Core read paths:** pricing, customer tracking, partner request lists, admin request details with authorization parity.
4. **Document/payment workflows:** presigned upload flow, object verification, payment receipt, policy document download, status transitions.
5. **Accounting:** insurer/rate history, deposits/withdrawals, actual insurance cost, refund ledger and report reconciliation.
6. **Async work:** notification outbox, WhatsApp callbacks, reminders, retention and cancelled-archive queue.
7. **Acceptance:** test positive and negative permissions, concurrency/idempotency, data counts, financial totals, object checksums and archive restore.

## Acceptance gates

- Every source migration is mapped to either a D1 migration, Worker logic, R2 workflow, or a documented obsolete behavior approved after review.
- Every RPC used by the app has an equivalent operation and automated regression tests.
- All amounts reconcile exactly; no floating-point arithmetic for money.
- Every route has role/scope tests and consistent error/status semantics.
- Production export/import and object copy are reconciled before cutover.
- Rollback procedure and backup/restore have been exercised.
- No production change until all gates pass.

## Important limits

The source migrations show intended database behavior, but they do not prove that every migration is currently applied in production. A complete read-only production schema/export and migration-history check is still required. No customer records, secrets, passwords, session tokens or raw identifiers belong in this repository.
