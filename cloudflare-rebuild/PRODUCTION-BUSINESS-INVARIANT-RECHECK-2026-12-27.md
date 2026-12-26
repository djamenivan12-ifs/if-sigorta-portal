# Production business-invariant recheck — 2026-12-27

## Scope and safety

Read-only inspection of PostgreSQL catalog metadata for selected production business tables: constraints, indexes and non-internal triggers. The query did not read business rows, document contents, secrets, or authentication tokens. No production objects or settings were changed.

This is a focused invariant inventory, not a complete 44-table schema export and not proof that a D1 implementation exists.

## Verified high-impact invariants

### Insurance requests

Live constraints enforce:
- source is exactly `direct` or `partner`, with a partner ID required only for partner-origin requests;
- status is one of `draft`, `waiting_payment`, `payment_review`, `payment_confirmed`, `policy_preparation`, `policy_available`, `payment_rejected`, or `cancelled`;
- preferred language is `fr`, `en`, or `tr`;
- duration is one or two years;
- policy end date cannot precede the start date when both are set;
- request code is unique; actual cost, calculated age and calculated price cannot be negative.

The live schema also has a partial direct-request fingerprint index excluding cancelled requests, normalized passport and kimlik lookup indexes, agent/partner list indexes, and a trigger preventing reuse of archived request IDs. The insurer-event trigger captures inserts, updates and deletes.

### Payments, refunds and policies

- A request can have at most one payment (`UNIQUE(request_id)`).
- Payment status is constrained to `waiting`, `submitted`, `confirmed`, or `rejected`; payment method is constrained to `bank_transfer` or `card`.
- Refund amount must be positive and within the declared upper bound; method, reason, reference and void metadata have explicit checks.
- Refund rows use a `BEFORE UPDATE OR DELETE` history guard.
- A policy row is limited to policy year 1 or 2, unique per request/year, and has a trigger that adopts a prepared document.
- A refunded-payment update guard exists.

These are business semantics, not just UI validation. Equivalent D1 behavior must be implemented server-side and tested against direct API calls and retry/concurrency cases.

### Documents and private-object references

- Uploaded document types are restricted to passport, kimlik front/back, payment receipt, and policy PDFs for years one and two.
- Only one uploaded document per request/document type is allowed.
- Document-preparation state is restricted to `prepared`, `adopted`, `deleting`, or `deleted`.
- Insert/update triggers on uploaded documents and policies adopt prepared documents.
- The preparation-retention index covers non-deleted rows by expiry/creation time.
- Cancellation-archive file rows have a composite primary key and a restrictive archive foreign key.

A Worker/R2 implementation must not treat an object path as proof that the object is safe to delete. It must preserve the reference checks and revalidate eligibility immediately before deletion.

### Notifications and idempotency

- Notification event keys are unique; provider message IDs are unique when non-null.
- Outbox delivery and processing statuses are checked against explicit allowed sets.
- Pending/failed/processing delivery rows have a partial scheduling index.
- Workflow operations are uniquely keyed by request and operation key.
- Partner submission operations are uniquely keyed by partner and submission ID.

These constraints support retry-safe delivery and workflow operations. D1 parity tests should verify duplicate-key retries, changed-payload retries, concurrent claims, lease expiry, and failure recovery.

## Priority D1 parity backlog

| Priority | Invariant group | Required D1 proof before migration |
|---|---|---|
| P0 | Authentication and authorization | Every route enforces trusted session/role/partner scope; no browser-supplied role is trusted. |
| P0 | Request/payment transitions | Allowed status transitions, payment uniqueness, atomic confirmation, and idempotent operation keys. |
| P0 | Document lifecycle | Private R2 only; path/reference/size/hash checks; prepared/adopted/deleting/deleted lifecycle and no deletion on verification error. |
| P0 | Refunds/accounting | Exact monetary validation, refund/payment consistency, immutable history and atomic ledger effects. |
| P1 | Request duplicate detection | Passport/kimlik normalization and cancellation-aware uniqueness semantics. |
| P1 | Notification outbox | Unique event keys, lease ownership, retry bounds, delivery state checks and provider-message deduplication. |
| P1 | Policy years and history | At most one policy per request/year, document adoption, insurer history baseline and append-only event behavior. |
| P2 | Query-performance indexes | Reproduce indexes only after query plans and actual D1 query shapes are defined. |

## Important limitations

1. The existing D1 migrations currently cover the control plane and public address catalogue, not the production business schema. This report does not add business tables or migrate data.
2. PostgreSQL triggers, row locks, partial indexes and exact numeric behavior are not automatically portable to SQLite/D1. Each needs an explicit equivalent and a regression test.
3. The earlier migration-ledger mismatch remains unresolved; this inventory verifies live catalog objects but does not identify which source migration created each one.
4. All public tables were previously inventoried with RLS enabled. D1 has no PostgreSQL RLS runtime; authorization must be implemented in the Worker layer.
5. No D1/R2 preview resource has been verified in this task. No deployment or cutover is authorized.

## Verification status

Repository-wide Code checks completed successfully for commit `e745ebd8f48063eed13033ecf2fac87a6edbc1ea`, including `npm run check` and `npm run build` (workflow run `52021699628`). The 93-test Worker run was successful on an earlier commit; it should not be represented as a new run on this documentation-only commit.
