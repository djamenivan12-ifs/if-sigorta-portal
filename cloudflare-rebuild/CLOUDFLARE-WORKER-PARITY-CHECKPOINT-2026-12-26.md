# Cloudflare Worker parity checkpoint — 2026-12-26

## Source inspection

Reviewed the isolated branch's current `cloudflare-rebuild/worker/src/index.ts` and `worker/wrangler.toml`. The Worker currently implements only:
- `GET /health`
- `GET /ready` with optional D1 `SELECT 1` and R2 list probes
- CORS preflight for explicitly allowlisted origins
- security and no-store headers
- JSON 404/405 handling

The Wrangler config uses preview placeholders for D1/R2, sets `APP_ENV=preview`, and contains no production identifiers or secrets.

## Parity assessment

The Worker currently has **no business API routes** and does not yet implement authentication/session verification. It does not yet implement direct or partner request creation/tracking, admin/partner paging, pricing, accounting, payment/refund workflows, notification outbox processing, documents/signed downloads, archives/retention, renewals, or IF AUTO/Skyline operations. This matches the rebuild status file's declared limitations; it is not a production regression because the existing frontend/backend has not been switched to this Worker.

Recent read-only production audits now provide implementation contracts for:
- direct and partner request duplicate prevention and privacy;
- partner submission idempotency and draft versioning;
- price-grid optimistic concurrency and range-overlap validation;
- accounting operation idempotency, insurer deposits/withdrawals, rate history and frozen costs;
- refunds, payment immutability, notification leases/retries/callbacks;
- storage cleanup and cancelled-request archival safeguards.

## Blocking prerequisites before business-route implementation

1. Complete schema/migration reconciliation against live definitions; the production ledger and tracked SQL inventory do not match one-to-one by name/timestamp.
2. Produce and privately retain a consistent schema/data inventory, plus a storage-object manifest and auth aggregate inventory. Never commit personal data, passwords, tokens or session cookies to GitHub.
3. Choose and validate the authentication/session migration design; current Supabase role checks rely on `auth.users.raw_app_meta_data.role` and partner-to-auth-user linkage.
4. Design D1 tables/constraints with explicit transaction-safe replacements for PostgreSQL GiST exclusion constraints, advisory locks and `SKIP LOCKED`.
5. Build an endpoint-by-endpoint parity matrix tied to the 66 source API route files, then add tests before wiring routes to live frontend traffic.
6. Create a preview-only D1/R2 environment and run import/reconciliation/restore tests before considering any cutover.

## Safety status

No production API was called through the Worker, no Cloudflare resource was deployed, no production data was exported/imported, and no DNS or frontend configuration changed. The Worker remains a health/readiness scaffold only.
