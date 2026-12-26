# Core business parity contract for D1 — 2026-12-27

Status: design contract based on live read-only PostgreSQL catalog inspection. This is not an executable migration and has not been applied to D1.

## Critical invariants confirmed from live definitions

### Insurance requests and pricing
- Nationality-specific pricing is retired for new requests: a new request cannot set `nationality_rate_id`; an existing frozen quote cannot have its tariff replaced.
- When an insurer is selected for an eligible legacy quote, the recorded cost rate and actual cost must match the active standard cost rate for insurer, age, duration, and effective date.
- Once an insurer has been assigned, the insurer, rate reference, and frozen actual cost cannot be replaced by ordinary updates.
- Public catalogue access is limited to location tables and active public insurance prices; all other business writes must remain server-authorized.
- An archived cancelled request ID cannot be reused.

### Refunds and payments
- Refund amount must be positive, capped at 999,999,999.99, and rounded to cents; reason and reference are required and length-limited.
- Refund method is one of `bank_transfer`, `cash`, `card`, or `other`.
- Refund voiding is a single documented transition: `voided_at`, `voided_by`, and a non-empty bounded `void_reason` must be set together. A second void or changes to other refund fields are rejected.
- Refund history is permanent except for the narrow archived-cancelled-request cleanup path.
- If a non-void refund exists for a payment, payment request, amount, status, and verification timestamp are protected from changes.

### Documents
- Prepared uploads/policies must be adopted by the correct request. Expired or deleting/deleted preparations cannot be adopted.
- A prepared document belonging to another request is rejected.
- Existing untracked documents are not automatically treated as cleanup candidates.

### Accounting rates
- Cost rate values are non-negative, rounded to cents, ages are bounded and ordered, and duration is 1 or 2 years.
- Updates that change key rate values append the old values to the accounting rate history with actor and timestamp.
- Production trigger scope is specifically changes to `min_age`, `max_age`, `real_cost`, `effective_from`, or `is_active`; insurer/duration-only changes do not independently create a history row. The trigger reads `app.accounting_actor` for `changed_by`. D1 migration `0004` mirrored the field-change scope but initially wrote `changed_by = NULL`. Migration `0005` adds a singleton actor-context row read by the trigger; a trusted Worker must set actor, update the rate, insert the accounting operation, and clear actor in one transactional D1 batch.
- Established nationality rate rows are immutable; a new effective grid must be inserted rather than editing an old row.
- The current nationality-rate table is constrained to nationality code `CG`; do not broaden this rule based on UI labels alone.

## D1 implementation requirements

1. Use integer minor units for monetary values where feasible; define conversion and rounding at API boundaries to avoid floating-point drift.
2. Use explicit `BEGIN`/transactional D1 batches for refund + payment checks, request + insurer-cost freeze, and document preparation adoption.
3. Implement conditional updates (`WHERE status = expected_previous_status`) and verify affected row count for state transitions.
4. Add a permanent audit/outbox record in the same transaction for every critical state change; make operation keys unique to prevent retries from duplicating work.
5. Add partial unique indexes for non-cancelled duplicate fingerprints and policy year per request only after exact source predicates have been recovered and translated.
6. Rebuild pricing overlap protection explicitly: PostgreSQL `btree_gist`/range semantics do not translate to a plain SQLite unique constraint. The write service must reject intersecting active age ranges for the same insurer/duration/effective date, under a transaction.
7. Keep all business tables inaccessible to public routes by default. Only explicitly reviewed catalogue reads may be unauthenticated.

### Accounting operation idempotency — migration 0006

- D1 migration `0006_accounting_operation_idempotency` creates a separate `accounting_operation_idempotency` registry with a unique operation key and a unique foreign-key reference to the corresponding accounting operation. Existing historical operations remain valid without registry entries, and the migration is safely re-applicable.
- New mutation handlers must derive a stable key from the operation type and target resource, scope it to the authenticated actor/tenant where appropriate, and insert the registry row in the same transaction as the state change and accounting operation.
- A duplicate key must not repeat side effects. The handler must load and return the prior recorded outcome only after verifying that the repeated request is semantically identical; mismatched reuse must fail closed.
- Never trust a client-provided actor identity. Treat an idempotency key as a retry control, not as authorization.
- The schema and constraints have SQLite regression tests only. No payment/refund route uses this key yet, and D1 production semantics remain unverified until a preview database is provisioned.

## Regression test matrix required before any business route is enabled

| Area | Must reject | Must accept |
|---|---|---|
| Refund creation | zero/negative/over-cap amount; invalid method; blank/overlong reason or reference | positive cent-rounded amount and valid required metadata |
| Refund void | partial void metadata; second void; edits to amount/payment/request | first complete, documented void |
| Payment after refund | change protected payment fields while a non-void refund exists | unrelated allowed metadata changes, if source rules permit |
| Quote/cost freeze | set retired nationality tariff on a new request; replace frozen insurer cost | valid standard rate selected for age/duration/effective date |
| Prepared documents | expired/deleting preparation; wrong request ownership | unexpired preparation adopted by its own request |
| Archive | reuse archived request ID | newly generated, never-archived ID |
| Pricing grid | overlapping active age ranges in the same effective scope | non-overlapping valid ranges |
| Authorization | client/partner/agent accesses another owner's dossier or writes admin-only fields | permitted role acting on an owned/assigned record |

## Not yet safe to implement

- Exact status enums and transition graph must be recovered from all source migrations and route handlers.
- Full SQL definitions for three production-ledger migrations are not present as tracked filenames.
- The complete source columns, indexes, and constraints for all 44 tables still need a normalized extraction and reconciliation.
- No D1 schema has been applied, no production rows have been exported, and no live Worker route has been connected to customer data.

## Evidence and safety

Derived from read-only catalog queries of `pg_get_functiondef`, `pg_policies`, `information_schema.columns`, `information_schema.table_constraints`, and the production migration ledger on 2026-12-27. No customer rows or document bodies were queried. No writes or deployments occurred.

## Rate-change actor context — migration 0005

- `accounting_rate_actor_context` is a singleton table with row `singleton_id = 1`; its actor must be `NULL` outside a successful mutation batch.
- A future trusted rate-write service must authenticate and authorize the actor independently; it must not accept the actor identity from the request body.
- The service must submit one transactional D1 batch in this order: set context actor, update the rate, insert `accounting_operations` with the same actor and operation key, clear context.
- The trigger snapshots the old rate and reads the actor from that context. If any statement fails, the transaction must roll back the rate, snapshot, audit record, and context changes together.
- No rate-write route is implemented or exposed yet. Migration 0005 and its SQLite regression test establish the schema mechanism only; actual D1 batch behavior and concurrency guarantees must be verified against a provisioned preview D1 before enabling writes.
