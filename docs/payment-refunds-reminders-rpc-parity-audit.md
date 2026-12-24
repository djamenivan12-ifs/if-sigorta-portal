# Payment decisions, refunds and reminder claims: migration parity audit

**Scope:** static review of `lib/insurance/decidePayment.ts`, `lib/admin/requestScope.ts`, and the production-branch SQL migrations `20260924124540_client_refunds.sql`, `20261101154112_payment_reminders.sql`, and `202609130001_accounting_integrity.sql`. This is a source review, not a live database test.

## 1. Payment decision RPC is a security and correctness boundary

The application wrapper calls `decide_payment` with request ID, payment ID, submitted timestamp, action, reason, actor and operation UUID. It translates SQL/PostgREST error codes into HTTP responses and validates the returned success flag, action and final status.

**D1 parity requirements**
- Preserve the same operation identifier across client retries; do not generate a new idempotency key for a retry of the same decision.
- Validate that the returned action/status correspond to the requested operation.
- Map not-authorized, not-found, stale/concurrent state, invalid input and unavailable migration/RPC separately.
- Keep the payment decision in a single transactional operation. A sequence of independent D1 writes would risk partial confirmation/rejection.
- Inspect and port the actual `decide_payment` function body before implementing a replacement; this audit did not fetch that function's definition.

## 2. Request scope must be enforced in the write itself

`applyRequestScope` limits agents to assigned or unassigned requests in list views, while `applyRequestMutationScope` adds `assigned_agent_id = userId` to an agent's mutation query.

The status route additionally authenticates the current session and permits only admin/agent roles. A D1 port must not rely on a filtered list or UI visibility as authorization. Every sensitive read/write must validate the actor and assignment at mutation time, ideally in the same transaction or conditional statement. Recheck admin role storage and session mapping when replacing Supabase Auth; do not trust a client-supplied actor ID by itself.

## 3. Refund history has deliberate immutability and concurrency rules

The SQL defines `client_refunds` with:
- positive, two-decimal bounded amount; required date, payment method, reason and reference;
- foreign keys to payment and request using `ON DELETE RESTRICT`;
- permanent history: delete is rejected; only a first documented void is allowed;
- payment row locking while recording or voiding refunds;
- total non-voided refunds cannot exceed the confirmed payment's expected amount;
- refund date cannot precede payment confirmation in `Europe/Istanbul`;
- changing key payment fields is blocked while a non-voided refund exists;
- proof paths are constrained to actor/refund-specific paths and allowed file extensions.

The record function is idempotent only when a repeated refund ID has the same stored fields; conflicting reuse raises a conflict. The void function returns the already-voided row on retry. D1 migration must preserve those semantics, including concurrent partial-refund protection with a transaction and a payment-scoped serialization strategy. SQLite/D1 does not offer PostgreSQL row-level `FOR UPDATE` or PL/pgSQL triggers, so equivalent safeguards need explicit transactional SQL and/or carefully designed application services. Do not silently relax immutable history or amount caps.

The SQL authorization check reads `auth.users.raw_app_meta_data->>'role' = 'admin'`. Replacing that with a caller-supplied `p_actor` alone would be a privilege escalation. The D1 design must derive/verify the actor from a trusted authenticated session and its server-controlled role.

## 4. Accounting writes depend on PostgreSQL-specific protections

The accounting migration uses:
- a transaction-scoped advisory lock to serialize writes;
- an exclusion constraint preventing overlapping active age bands for the same insurer, duration and effective date;
- a unique normalized insurer name index;
- optimistic concurrency through `updated_at` version checks for rate/company updates;
- an operation ledger for idempotency on `deposit`, `create_rates` and `create_company`;
- a rate-history trigger that captures prior values.

These features do not translate automatically to D1. In particular, do not treat a normal unique index as equivalent to the range-overlap exclusion constraint. Implement overlap checks and writes atomically, add database constraints where possible, preserve version checks, and explicitly design idempotency for all operations that can be retried. The inspected function does not create an operation-ledger entry for every action (for example, the code path for `update_rate` has no operation ID handling), so parity should be documented rather than assumed.

## 5. Payment-reminder claiming has queue semantics

The reminder migration stores one row per request, with a token and `processing/sent/skipped/failed` status. The claim function:
- only considers waiting-payment requests at least 15 minutes old and not earlier than the supplied `p_since`;
- excludes requests that already have a reminder, any payment, or a payment-receipt document;
- skips inactive partners;
- orders by request creation and claims at most three per call;
- uses `FOR UPDATE SKIP LOCKED` to reduce duplicate concurrent claims.

A D1 implementation must preserve bounded batches, idempotent one-reminder-per-request claiming, eligibility revalidation before sending, and a token/lease strategy for crashed workers. SQLite has no direct `SKIP LOCKED` equivalent. A plain read-then-insert without a unique constraint/transaction can double-send reminders. This file does not include the worker's completion function, so sent/failed/retry transitions still require a separate call-site and migration review.

## 6. Storage and deployment cautions

Refund proof uploads use a private `refund-proofs` bucket with a 4 MiB limit and PDF/JPEG/PNG MIME allow-list. Preserve private access, size/type validation and actor/refund path binding if this moves to R2. Do not copy proof objects to a new provider until retention, access control, region and KVKK review are complete.

## Verification status

- **Verified by source inspection:** wrapper contract, request-scope helpers, refund table/functions/triggers, reminder claim function, accounting integrity function and constraints in the named files.
- **Not verified in this pass:** live production function definitions versus repository migrations; the reminder completion worker; actual D1 transaction behavior; runtime/concurrency tests; any Cloudflare deployment.
- **Required before cutover:** automated parity tests for concurrent payment decisions, duplicate retries, simultaneous partial refunds, refund void retries, overlapping rate ranges, stale version updates, duplicate reminder claims and worker-crash recovery.
- **No production data or configuration was changed by this audit.**
