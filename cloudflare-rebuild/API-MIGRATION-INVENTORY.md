# API migration inventory

Source baseline: develop at 4749d6167250fa1f7e48794e11a9f8bee661ea55. This inventory is derived from the repository tree; it is a scope map, not a claim that endpoints are migrated.

## Public client workflows
- /api/requests, /api/requests/upload-url, /api/requests/[id]/cancel
- /api/requests/[id]/payment, /api/requests/[id]/payment-upload-url
- /api/tracking, /api/tracking/payment-receipt, /api/tracking/payment-receipt-upload-url, /api/tracking/policy
- /api/insurance/price, /api/contact-settings, /api/bank-settings, /api/turkey

## Partner workflows
- /api/partner/me, /api/partner/draft, /api/partner/requests
- /api/partner/requests/upload-url, /api/partner/requests/[id]/documents/[documentId]
- /api/partner/requests/[id]/payment, /api/partner/requests/[id]/payment-upload-url, /api/partner/requests/[id]/policy
- /api/partner/insurance/price

## Admin and operations
- Accounting: companies, deposits, rates, withdrawals, nationality grids, refunds and refund proof.
- Dossiers: assignment/claim, status, notes, documents, insurance options, policy upload, policy edits, WhatsApp.
- People: agents, partners, partner prices, clients and client notes.
- Admin settings: bank, contact, prices.
- Reporting/maintenance: dashboard/reporting endpoints, dossier export, search, archives, notification diagnostics/process/retry, maintenance and payment-reminder cron.
- Webhooks: WhatsApp inbound webhook.

## Migration order and gates
1. Contract tests first. Capture request/response examples for each endpoint and assert validation, authorization, side effects, and error codes. No secrets or customer PII in fixtures.
2. Identity and authorization. Inventory Supabase Auth users, role metadata, partner links, session/cookie behavior, password-reset flow, and every requireRole / requireApiRole / requirePartner use. Preserve role semantics before porting business endpoints.
3. Read-only reference data. Contact settings, bank settings, Turkish province/district data, and pricing reads. Validate cache and failure behavior.
4. Customer request lifecycle. Quote, deduplication, create request, tracking, payment receipt, policy download. Keep files private and authorization equivalent.
5. Partner lifecycle. Draft replay/idempotency, partner scope, request/payment/policy workflows, price grids.
6. Admin lifecycle and accounting. Atomic writes, history, audit actor, refunds, withdrawals, balances and monthly reports.
7. Outbox/notifications and scheduled jobs. Idempotency, retry/dead-letter visibility, timezone semantics (Europe/Istanbul), WhatsApp signature verification, email provider behavior.
8. Cutover. Shadow/parallel verification, reconciliation of row counts and totals, explicit rollback switch; only then change production routing.

## Required parity evidence per endpoint
- Input validation and response schema.
- Role/scope test matrix (anonymous, customer tracking, partner A/B, admin, agent).
- Database invariants and transaction boundaries.
- Side effects: R2 object operations, notification outbox, audit log, and third-party provider calls.
- Idempotency/replay and concurrent-request behavior.
- Regression test against a non-production dataset.

## Known implementation rule
Do not expose raw D1 rows to the public API. Public tracking must use the existing tracking authorization model, not only a request UUID or passport/kimlik number. Keep insurance policy files, identity documents and payment receipts private in R2; downloads must go through an authorized short-lived route.
