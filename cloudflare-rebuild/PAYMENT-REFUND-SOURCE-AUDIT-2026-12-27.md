# Payment and refund parity audit — 2026-12-27

Status: read-only source audit for the Cloudflare/D1 rebuild. This is a specification, not an executable migration. No production data was read beyond catalog definitions and constraints; no writes were performed.

## Refund creation: `record_client_refund`

The live PostgreSQL function establishes the following rules:

- Only a user whose trusted `auth.users.raw_app_meta_data.role` is `admin` may create a refund.
- Required inputs: refund ID, payment ID, amount, date, method, reason, reference. Proof path is optional.
- Amount must be greater than zero, no more than 999,999,999.99, and exactly representable to two decimal places. D1 should store integer minor units, not floating-point values.
- Refund date must not be in the future according to the `Europe/Istanbul` calendar date.
- Method must be one of `bank_transfer`, `cash`, `card`, `other`.
- Trimmed reason length: 1–1000 characters. Trimmed reference length: 1–200 characters.
- If supplied, proof path must match the actor ID, refund ID, a 64-character lowercase hexadecimal token, and a `.pdf`, `.png`, or `.jpg` suffix.
- The function locks the payment row before calculating totals, serializing concurrent refunds against the same payment.
- Payment must exist, be `confirmed`, have a positive expected amount, and have `verified_at` set. Refund date cannot precede the Istanbul-local date of payment verification.
- Sum only non-voided refunds. Reject if existing non-voided refunds plus the proposed amount exceed the payment's expected amount.
- The refund's `request_id` is taken from the locked payment, not from caller input.
- Retry with an existing refund ID is accepted only if payment, amount, date, method, trimmed reason/reference, proof path, and creator all match. Reusing the ID for a different payload fails with a conflict.
- Both payment and request foreign keys on `client_refunds` use `ON DELETE RESTRICT`; payment/request history must not be cascaded away.

## Refund void: `void_client_refund` and table guards

- Only an admin may void; trimmed reason must be 1–1000 characters.
- The function reads the refund's payment ID, locks that payment, then locks the refund row before changing it.
- First void sets `voided_at`, `voided_by`, and `void_reason` together.
- A repeated void call currently returns the already-voided refund without another update. Therefore the API behavior is idempotent for retries, even though a second state transition is not allowed.
- Table CHECK constraint requires all three void fields to be null together or all to be populated, with a non-empty trimmed reason of at most 1000 characters.
- The trigger rejects deletes except for the narrow archived-cancelled-request cleanup exception. For updates, only a first documented void is permitted; refund business fields and existing void metadata cannot be edited afterward.
- The trigger alone does not make arbitrary direct SQL writes safe; keep business-table writes behind the trusted Worker service.

## Payment protection after refunds

- If any non-voided refund exists for a payment, the production trigger protects `request_id`, `expected_amount`, `status`, and `verified_at` from change.
- `payments` currently has a unique constraint on `request_id`, status enum `waiting | submitted | confirmed | rejected`, payment method enum `bank_transfer | card`, and a non-negative nullable expected amount.
- A D1 implementation must check refund totals and payment updates in the same transaction. A read-then-write sequence outside a transaction can oversubscribe the collected amount under concurrent requests.
- Voiding a refund removes it from the non-voided total; preserve the immutable history and audit the void.

## Important implementation distinction

The existing D1 migrations do not yet define the production `payments`, `client_refunds`, or `insurance_requests` business schema. Do not add a refund-only table with pretend foreign keys or expose a refund endpoint before the prerequisite business schema and authorization layer exist. The next implementation step is to recover and reconcile the full table definitions, then add the related payment/refund schema slice and SQLite regression tests together.

## Regression cases to implement before enabling routes

1. Reject unauthorized non-admin refund creation and void.
2. Reject zero, negative, over-cap, or sub-cent amounts.
3. Reject future refund date, unsupported method, blank/overlong reason/reference, and malformed proof path.
4. Reject missing/unconfirmed payment, missing verification timestamp, refund date before verification, and refund total exceeding collected amount.
5. Accept concurrent partial refunds only while their combined non-voided total remains within expected amount.
6. Accept an exact retry of the same refund ID/payload; reject changed-payload reuse.
7. Accept the first documented void; repeated void retry returns the existing record without a second transition.
8. Reject partial void metadata, editing refund fields after void, and ordinary refund-history deletion.
9. Protect payment request/amount/status/verification timestamp while a non-void refund exists; permit those changes only when the source rules allow them and no non-void refund remains.
10. Verify all refund/payment/request updates and audit entries roll back together when any statement fails.

Evidence: read-only `pg_get_functiondef` and `pg_get_constraintdef` results from the live public PostgreSQL catalog on 2026-12-27. No customer rows or document bodies were queried.
