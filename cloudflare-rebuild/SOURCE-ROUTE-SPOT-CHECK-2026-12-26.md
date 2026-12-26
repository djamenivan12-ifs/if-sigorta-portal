# Source route spot-check against production contracts — 2026-12-26

Source branch inspected: `develop`. This is a focused source-code read of six representative routes, not a full review of all 66 route files.

## Direct request creation — `app/api/requests/route.ts`

The route imports server-side price calculation, rate limiting by client IP, date/address validation, stored-document verification and document preparation/copy helpers, and uses the private `insurance-documents` bucket. Constants observed: PDF/JPEG/PNG, max file size 10 MiB, IP limit 8 requests per 10 minutes. The route's full body was not retrieved in this spot-check, so no claim is made that every imported guard is applied on every path.

**Parity checklist:** preserve server-calculated price (never trust client calculatedAge/calculatedPrice), rate limit semantics and Retry-After, strict upload-session/document ownership, actual stored-object verification, required document completeness, and atomic request + metadata creation with duplicate/privacy rules from the production RPC audit.

## Partner request creation — `app/api/partner/requests/route.ts`

The route imports `requireApiPartner`, partner-specific server price calculation, address validation, document preparation and stored-document verification. It accepts a submission ID and upload-session ID, and allows calculated age/price to be optional in its input type. Its upload size/type constants match the direct route (10 MiB, PDF/JPEG/PNG).

**Parity checklist:** derive partner ID from the authenticated session, not body fields; calculate the partner tariff server-side; preserve submission ID replay and altered-payload conflict behavior; verify each staged document belongs to the same partner/upload session before moving it into final R2 paths.

## Bulk partner price update — `app/api/admin/partners/prices/route.ts`

Only admin role is allowed. The route validates ranges, requires `confirmAll=true` and a 32-character lowercase hex revision, rejects overlapping active age ranges, and calls `save_all_partner_price_grids`. It maps stale-state conflicts to HTTP 409, invalid data to 400, and unexpected failures to 500. It returns generic safe errors instead of raw database errors.

**Parity checklist:** keep explicit bulk confirmation, revision compare-and-swap, pre-validation, atomic all-partner update, conflict response semantics and generic error messages.

## Insurer withdrawals — `app/api/admin/accounting/insurance-withdrawals/route.ts`

POST and PATCH delegate to shared `accountingMutation` with validated bodies for `withdrawal` and `cancel_withdrawal`. The route's wrapper is where admin authentication, idempotency and error mapping are likely centralized; inspect `lib/accounting/api` and validation before porting rather than reproducing logic from the route alone.

## Notification processing — `app/api/admin/notifications/process/route.ts`

Admin role is required; the route invokes `processOutbox()`, returns its result on success and a generic 503 if the queue is unavailable. Full claim/send/finish behavior is in the helper and must be read before implementing a Worker equivalent.

## WhatsApp webhook — `app/api/webhooks/whatsapp/route.ts`

GET verifies the subscription token and returns the challenge only on a valid subscription request. POST requires the WhatsApp/Meta app secret, caps request body at 1 MiB, verifies the `x-hub-signature-256` signature before JSON parsing, then delegates status handling to `recordWhatsAppStatuses`. Failure paths use 403/413/400/503 rather than processing unverified payloads.

**Parity checklist:** verify webhook signatures over the exact raw body bytes, enforce the body limit before parsing, keep secrets in Worker secrets, and make provider callback processing idempotent and monotonic according to the audited database function.

## Important limitation and next action

This spot-check confirms the source routes rely on shared helpers that are not yet implemented in the Cloudflare Worker. Next inspect those shared helpers (auth/session, request pricing and uploads, accounting mutation, notification outbox and WhatsApp status processing), then build a complete route-by-route parity matrix. No source route was changed, no production data was accessed by these route reads, and no deployment or DNS change was made.
