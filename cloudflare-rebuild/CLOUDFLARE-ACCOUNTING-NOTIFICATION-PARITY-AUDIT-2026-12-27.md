# Cloudflare parity audit: accounting and notification execution — 2026-12-27

## Scope and evidence

This pass reopened the three previously referenced audit reports on `rebuild/cloudflare-first`, the current Worker entrypoint, and the source routes/helpers on `develop`. It also queried deployed PostgreSQL function definitions read-only. No customer rows were exported, no production routines were executed, and no production configuration or data was changed.

## Confirmed source contracts

### Accounting API boundary

`lib/accounting/api.ts` centralizes accounting writes:
- Server-side `requireApiRole(["admin"])` is mandatory before parsing/mutating.
- Input passes an action-specific validator.
- The authenticated session's user ID is passed to `accounting_write`; actor identity must never come from a client-supplied field.
- Error mapping is part of the API contract: missing schema/RPC → 503; insufficient or incomplete balance → 409; duplicate insurer/rate → 409; stale version/idempotency conflict → 409; missing row → 404; validation → 4xx; unexpected failures → generic 503.
- Successful writes invalidate `/admin/comptabilite` layout and return no-store JSON.

### Accounting transaction invariants

Live `accounting_write` and `accounting_write_base` definitions confirm:
- Accounting writes are serialized in PostgreSQL and use operation IDs. Exact actor/action/payload replay returns the stored result; conflicting reuse is rejected.
- Deposits require an active insurer and positive amount at two-decimal precision.
- Cost-rate creation creates both one-year and two-year rates for each age band.
- Rate/company updates use optimistic version timestamps.
- Withdrawal creation checks both current available balance and historical balance at the withdrawal date, and refuses unknown insurer commitments.
- Withdrawal cancellation is a metadata transition, not deletion.
- Rate changes append the prior state and actor to `insurance_cost_rate_history`.
- Actual insurer cost is distinct from deposits and is accounted for only under production-defined request statuses and effective dates.

Cloudflare implementation must use exact decimal/minor-unit arithmetic, transactional compare-and-swap, durable operation replay records, append-only history and equivalent status/time boundaries. Do not implement this by copying calculations into individual route handlers.

### Notification outbox

Live routines confirm:
- Claims are bounded to at most three due pending/failed events per call, under five attempts, with a generated lease token and incremented attempt count.
- Completion must match the current event ID + lease token + processing state. Stale workers must not finalize a newer claim.
- Successful provider acceptance requires a provider message ID and is distinct from delivered/read delivery evidence.
- Delivery callbacks are idempotent and monotonic: read/delivered evidence cannot be overwritten by stale weaker failure evidence.
- Manual retry is admin-only, requires an audit reason, and only resets failed events or processing events with leases older than ten minutes.
- Manual policy WhatsApp claims require admin/agent scope, agent assignment where applicable, policy_available state, all required policy PDFs (including year two for two-year contracts), stable operation ID, recipient validation, cooldown/in-flight protections and audit records.
- Partner-source notifications use partner contact details; direct-source notifications use the client snapshot/current client. An automatic pending event should be adopted rather than duplicated.

### WhatsApp webhook source route

`app/api/webhooks/whatsapp/route.ts`:
- GET verifies subscription mode/token and returns the challenge only for a valid subscription.
- POST requires the Meta app secret, caps the request body at 1 MiB, verifies `x-hub-signature-256` before JSON parsing, and returns safe 403/413/400/503 outcomes.
- The Worker must verify HMAC against the exact raw bytes before parsing; string-length-only limits should be replaced with a byte-accurate limit.

### Current implementation gap

The Cloudflare Worker remains a health/readiness skeleton: `/health`, `/ready`, CORS/security headers, and 404 for all domain routes. None of the above business routes are implemented there. The existing source route inventory is a spot-check, not a complete 66-route parity certification.

## Required acceptance tests before claiming parity

1. Accounting: exact operation replay, conflicting operation ID, stale rate/company version, overlapping age bands, actor attribution/history append, insufficient current balance, insufficient historical balance, unknown commitments, cancellation without deletion.
2. Outbox: lease expiry, stale finish token, provider accepted but HTTP response lost, duplicate/out-of-order webhook callbacks, read then failure callback, five-attempt ceiling, manual retry role/reason, duplicate manual policy send, two-year PDF completeness.
3. Webhook: missing secret, invalid signature, oversized raw body, malformed JSON, duplicate callback, safe failure statuses.
4. Authorization: forged actor ID, non-admin accounting write, agent assigned/unassigned scope, partner contact isolation.

## Next implementation sequence

1. Continue reading shared source helpers and enumerate all 66 routes into an explicit parity matrix.
2. Finish comparing production migration definitions and schema/relationship metadata.
3. Only then author executable D1 domain migrations from verified source schema—not guessed columns.
4. Implement auth/session and storage ownership before exposing domain writes.
5. Add accounting/outbox/webhook routes with unit tests and test fixtures.
6. Obtain a consistent private source export and R2 manifest, reconcile counts, and rehearse import/restore before any deployment or cutover.

## Safety

No production data/schema/configuration, DNS, secrets, or Cloudflare deployment was changed. Production remains on its current Supabase-backed setup. A consistent source export, auth compatibility plan and storage reconciliation are still prerequisites to cutover.
