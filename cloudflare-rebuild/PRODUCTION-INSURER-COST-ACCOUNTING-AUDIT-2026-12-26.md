# Production insurer-cost and accounting workflow audit — 2026-12-26

Read-only inspection of deployed PostgreSQL function and trigger definitions. No business function was executed and no production rows were changed.

## Insurer cost-rate history

The active `accounting_rate_history` trigger runs before updates to `insurance_cost_rates`. If age bounds, real cost, effective date, or active state changes, it appends the previous values to `insurance_cost_rate_history`, including actor from transaction-local `app.accounting_actor` and change timestamp. The accounting write function sets this actor context for the transaction.

**Cloudflare requirement:** every edit must append the previous state and authenticated actor in the same transaction. Never overwrite or delete historical cost-rate evidence. Verify all rate-write routes use the same actor/audit mechanism.

## Accounting operation idempotency and locking

`accounting_write_base` and `accounting_write` serialize accounting mutations with an advisory lock. Operations with an operation ID are replay-safe only when actor, action and payload exactly match; conflicting reuse is rejected. The wrapper handles deposits, cost-rate creation/update, insurer company creation/update, and withdrawal/cancellation.

Specific behaviors observed:
- Deposit amounts are positive and capped at two decimal places; company must be active.
- Cost-rate creation inserts one- and two-year rows for each submitted age band, with up to 100 input rows.
- Rate/company updates compare a submitted version timestamp to `updated_at` and reject stale edits.
- Company names and active flags are validated; withdrawal actions are delegated to guarded balance logic.
- Withdrawal creation checks unknown insurer commitments, current available balance, and historical balance on the requested date. It locks company/request data and refuses a withdrawal that exceeds either balance. Canceling a withdrawal records cancellation metadata rather than deleting it.

**Cloudflare requirement:** use D1 transactions and idempotency keys with exact replay comparison; enforce integer-minor-unit or exact decimal arithmetic; preserve optimistic version checks; and compute insurer balances from deposits, non-cancelled withdrawals, and actual costs only for the same statuses/time boundaries as production. In particular, actual insurer costs and deposits are separate accounting concepts.

## Insurer quote-cost enforcement

The deployed `enforce_nationality_request_cost` trigger rejects new use of the retired nationality pricing relation, prevents changing a frozen nationality-rate reference, validates age/duration/effective date against legacy frozen quote data, and for legacy records freezes insurer cost after selection. Where a legacy request has no insurer assigned yet, first insurer selection must match the active standard insurer rate for age, duration and effective date.

The `nationality_rate_immutable` trigger rejects all updates and deletes to historical nationality-rate rows; changes must be represented as new effective rows.

**Cloudflare requirement:** do not revive retired nationality pricing. Keep legacy quote compatibility only where needed; preserve frozen quote/cost values, and add a new effective-dated row rather than rewriting historical nationality rates.

## Payment refund protection

The live trigger list confirms an enabled `guard_refunded_payment` trigger on payment updates. Its full definition is not included in this report; inspect it separately before translating payment-state transitions. Refund history and payment guards must remain consistent with the already-audited refund RPCs.

## Migration hazards

- PostgreSQL advisory locks and transaction-local settings do not map directly to D1. Replace them with transactionally safe compare-and-swap/idempotency operations.
- Do not assume the database trigger actor is automatically available in Cloudflare. Derive actor identity from a verified session and pass it through trusted server-side transaction logic.
- Maintain rate history, operation result, business write and activity/audit records atomically.
- Test concurrent duplicate operations, stale versions, overlapping effective date/age ranges, insufficient current and historical balance, withdrawal cancellation, and frozen policy cost invariants.

No production change, Cloudflare deployment, DNS change, or data migration was performed.
