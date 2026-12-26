# IF Sigorta Cloudflare API — isolated preview foundation

This Worker is deliberately limited to health/readiness endpoints. It does not yet read or write customer, insurance, accounting, or authentication data. Production traffic is not routed here.

## Why this first step
- Gives us a deployable Worker shape and explicit D1/R2 bindings.
- Prevents accidental claims that the backend has migrated before parity tests pass.
- Creates a migration-run ledger for checksummed, resumable data migration work.
- Keeps production resources and credentials out of source control.

## Local validation
Use Node.js 24+ for the built-in test runner and TypeScript type stripping. From the repository root:
- `node --test cloudflare-rebuild/worker/tests/*.test.mjs`
- Install Wrangler in this isolated folder or invoke it through a pinned project toolchain.
- `wrangler types`
- `wrangler d1 migrations apply if-sigorta-preview --local`
- `wrangler dev`
- `GET /health` should return 200.
- `GET /ready` returns 503 until both bindings are configured.

The automated tests cover health/readiness, missing bindings, allowed and rejected CORS preflights, unknown routes, unsupported methods, and cache headers. They do not replace a Wrangler runtime test.

## Before preview deployment
1. Create a separate preview D1 database and R2 bucket in the intended Cloudflare account.
2. Replace the placeholder D1 database ID with the preview ID only.
3. Run type-check and Worker tests.
4. Deploy to the workers.dev preview URL, not ifsigorta.com.
5. Verify origin policy, health/readiness, logs, and R2 privacy.

## Production cutover is blocked until
- Source tables, auth users/roles, RLS/RPC behavior, and storage object paths have a complete inventory.
- A production backup/export and restore rehearsal is verified.
- Data migration reports exact row counts and checksums and is idempotent.
- Authentication/session/password-reset parity and authorization tests pass.
- All core business workflows pass regression tests (requests, tracking, partner submissions, payments, policies, refunds, accounting, notifications, archives, and Skyline automation).
- A rollback procedure is rehearsed and approved.

Never put secrets, production identifiers, customer data, or public R2 access in this directory.
