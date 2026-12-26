# Cloudflare source-helper audit — 2026-12-27

## Files directly inspected on `develop`

- `lib/notifications/processOutbox.ts`
- `lib/notifications/whatsappStatus.ts`
- `lib/security/webhookSignature.ts`
- `lib/auth/requireApiRole.ts`
- `lib/auth/requireApiPartner.ts`
- `lib/accounting/api.ts`
- `lib/accounting/validation.ts`

This is source-code inspection only; no provider messages were sent and no production mutations were made.

## Authentication and scope

- `requireApiRole` calls Supabase `auth.getUser()`, then resolves role from `app_metadata`. The Worker must validate the session/token cryptographically and load trusted role metadata server-side; decoding a JWT without verification or accepting actor/role from request JSON is insufficient.
- `requireApiPartner` requires role `partner`, resolves the partner by `auth_user_id = user.id`, and rejects missing or inactive partner records. The partner ID must be derived from this lookup, never trusted from request input.
- Accounting routes require the admin role before validation or RPC invocation.

## Accounting validation contract

The shared validators enforce:
- Plain JSON object bodies, trimmed bounded strings, UUID syntax, real date format, boolean types and finite numeric amounts capped at 999,999,999.99 with no more than two decimal places.
- Rate ages are safe integers and max age cannot be below min age.
- New cost-rate batches contain 1–100 rows; rows are sorted and overlapping age bands rejected before reaching the database.
- Deposit and withdrawal operations require operation IDs; update-rate operations require a valid optimistic version.
- The route layer maps stale state and idempotency conflicts to HTTP 409, balance errors to 409, unavailable schema/RPC to 503 and missing records to 404.

D1 should use integer minor units for monetary values or a rigorously tested decimal representation; JavaScript floating-point arithmetic alone must not decide whether a balance is sufficient.

## Outbox sender contract

`processOutbox` claims at most three events through `claim_notifications`, processes each leased event, and then calls `finish_notification_result` with the event ID and lease token. Supported templates are:
- `payment_admin`: Resend email; idempotency key is the event ID.
- `assignment_email`: re-fetches the target Auth user and verifies current email and admin/agent role before sending through Resend; event ID is the provider idempotency key.
- `policy_available` and `partner_policy_available`: WhatsApp sends use the lease token as opaque callback data; returned provider message ID is mandatory.
- Unknown templates fail safely.

If the provider accepts a message but the completion write fails, the source intentionally throws an “verify before retry” error. Cloudflare must retain this ambiguity and use provider idempotency where supported; it must not blindly create a new event.

## WhatsApp status callback contract

- Ignore envelopes whose object is not `whatsapp_business_account`.
- Require configured phone-number ID to match webhook metadata.
- Accept only known statuses `sent`, `delivered`, `read`, `failed`; cap provider message ID at 512 characters; validate positive timestamp; parse the opaque callback UUID only if it matches UUID format.
- Persist each callback through `record_notification_delivery`; database failure yields a retryable webhook failure.
- Production database logic also supports stronger delivery statuses beyond this helper's current accepted set. The replacement must decide parity from the deployed routine and desired source behavior together, rather than silently widening or narrowing accepted statuses.

## Webhook signature portability issue

The current source helper uses Node `crypto.createHmac` over a string. In Workers, use Web Crypto HMAC over the exact raw request bytes and compare signatures in constant time (or use an equivalent vetted implementation). The route currently calls `request.text()` and limits JavaScript string length; for the Worker, read bytes once, enforce the 1 MiB byte limit, verify the signature on those bytes, then decode/parse JSON.

## Implementation order derived from this audit

1. Establish verified session validation and trusted role/partner resolution.
2. Add D1-backed operation IDs and transaction-safe write helpers.
3. Implement notification lease claim/finish and delivery callback persistence before connecting provider sends.
4. Port provider senders with secrets bound only in Worker environment and explicit idempotency behavior.
5. Add raw-byte webhook verification and regression tests for signatures, payload limits, duplicate callbacks, and stale leases.
6. Continue the full route inventory; these files do not constitute complete API parity.

## Safety

No production writes, provider calls, Cloudflare deployment, DNS change, or credential changes were performed. The Worker remains a minimal health/readiness skeleton.
