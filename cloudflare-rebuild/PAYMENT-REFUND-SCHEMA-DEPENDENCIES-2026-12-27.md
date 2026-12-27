# Payment/refund schema dependency map — 2026-12-27

Status: read-only catalog reconciliation for the Cloudflare rebuild. No DDL was applied to production or D1. No customer rows were queried.

## Canonical dependency graph

```
insurance_requests
  ├── payments (one row per request; request_id UNIQUE)
  │     ├── client_refunds (payment_id FK RESTRICT)
  │     └── payment_decision_operations (payment_id FK CASCADE)
  ├── client_refunds (request_id FK RESTRICT)
  ├── payment_decision_operations (request_id FK CASCADE)
  ├── workflow_operations (composite PK: request_id + operation_key)
  └── activity_logs (request_id FK CASCADE)
```

The diagram is intentionally asymmetric: deleting a request cascades to payments and activity/decision/workflow operation records, but a refund's restrictive foreign keys prevent deletion of its payment or request while refund history remains. The existing production cancellation/archive flow is a separate exception with narrow guards; do not flatten this into generic cascading deletion in D1.

## Table shape confirmed from the live catalog

### `payments`
- `id` UUID primary key, default generated UUID.
- `request_id` UUID, required, FK to `insurance_requests(id)` with ON DELETE CASCADE and UNIQUE, enforcing at most one payment per request.
- `payment_method` required; allowed values: `bank_transfer`, `card`.
- `expected_amount` numeric(10,2), required; non-negative.
- `status` required; allowed values: `waiting`, `submitted`, `confirmed`, `rejected`; default `waiting`.
- `submitted_at`, `verified_at`, `verified_by`, `rejection_reason` nullable; `created_at` required with current-time default.

### `client_refunds`
- UUID primary key; required payment and request references; both FKs use ON DELETE RESTRICT.
- `amount` numeric(12,2), > 0 and <= 999,999,999.99.
- Required `refund_date`, `payment_method`, `reason`, `reference`, `created_by`; optional `proof_path`.
- Method enum: `bank_transfer`, `cash`, `card`, `other`.
- Trimmed reason 1–1000 characters; trimmed reference 1–200.
- Optional void fields must be all null or all set; void reason trimmed 1–1000.
- The table has business triggers for immutable history / one documented void and for protecting payments with non-void refunds.

### `payment_decision_operations`
- UUID operation ID primary key, actor UUID, request/payment UUIDs, JSON payload/result, created timestamp.
- Request and payment foreign keys cascade on delete in the live schema.
- The `decide_payment` function serializes by operation ID, verifies actor role and agent assignment, locks the request/payment, validates expected status/submission timestamp, updates request/payment, adds an activity log, and stores a replayable result. A repeated operation ID with a different actor or payload fails closed.

### `workflow_operations`
- Composite primary key `(request_id, operation_key)`; request FK cascades on delete.
- Actor is nullable; payload/result are JSONB; created timestamp is required.
- Existing receipt submission uses a stable request-scoped operation key and compares actor and payload before returning the prior result.

### `activity_logs`
- UUID primary key with generated default; required request FK cascades on delete.
- Optional user UUID references `auth.users(id)`; required action; optional description; created timestamp default.

## Migration blockers before any D1 payment/refund migration

1. `insurance_requests` is a prerequisite, not an optional placeholder. Its live table includes 31 columns, including source/partner attribution, status, pricing snapshots, insurer/cost-rate links, client snapshot, and duplicate-submission fingerprint. A payment migration must reference the final D1 request primary key and the intended subset of these columns.
2. `clients`, `partners`, and trusted user/role identity also need a reconciled representation. Do not translate Supabase `auth.users` foreign keys to arbitrary user-supplied strings or accept role/actor IDs from request bodies.
3. D1 uses SQLite semantics and integer storage is preferred for money. The conversion must be explicit: payment expected amount in minor units; refund amount in minor units; source PostgreSQL numeric precision and max values must be checked before conversion.
4. SQLite/D1 transaction behavior must be tested for concurrent refund attempts and update guards. Do not rely on a separate SELECT followed by an unprotected INSERT.
5. Preserve the deliberate differences in deletion semantics: request/payment history cascades and refund restrictions must be represented intentionally, alongside the existing archive workflow.
6. Do not enable routes until the complete business schema, actor/role verification, audit logging, idempotency, transaction rollback tests, and preview D1 deployment have all passed.

## Verified scope

- Read-only catalog queries inspected column definitions, defaults, constraints, and foreign keys for `insurance_requests`, `payments`, `client_refunds`, `payment_decision_operations`, `workflow_operations`, and `activity_logs`.
- Function definitions for `record_client_refund`, `void_client_refund`, `decide_payment`, `submit_payment_receipt`, `guard_refunded_payment`, and `guard_client_refund_history` were reviewed in the preceding source audit.
- No customer records, uploaded document contents, or payment proof contents were read.
- No production writes, migrations, schedules, DNS changes, or deployments were performed.
