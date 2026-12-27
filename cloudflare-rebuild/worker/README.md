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
- `GET /ready` returns 503 until D1 and R2 are reachable and all required foundation migrations (`0001_control_plane` through `0008_immutable_accounting_ledger`) are recorded in `schema_migrations`. Migrations 0007 and 0008 make insurer rate history, accounting operations, and idempotency bindings append-only.

The automated tests cover health/readiness, missing bindings, missing required schema migrations, allowed and rejected CORS preflights, unknown routes, unsupported methods, and cache headers. They do not replace a Wrangler runtime test.

### Neighborhood catalog pagination

The neighborhood endpoint uses bounded keyset pagination because a single district may contain many thousands of rows:

- `GET /api/catalog/districts/{districtId}/neighborhoods` returns up to 200 rows by default.
- Optional `limit` accepts integers from 1 through 500.
- Optional `afterId` is an exclusive numeric ID cursor; use the returned `pagination.nextCursor` for the next page.
- Response shape: `{ data: [...], pagination: { limit, nextCursor, hasMore } }`.
- Ordering is by stable numeric ID to keep cursor traversal deterministic; SQL values are bound parameters, not interpolated into query text.
- Invalid, unsafe, or excessive pagination parameters return HTTP 400. This endpoint is new and remains preview-only; consumers should use the pagination object rather than assume all neighborhoods arrive in one response.

## Address catalog preparation (preview only)

When a complete, approved address-catalog JSON export is available, validate it and generate an insert-only SQL file:

```sh
node cloudflare-rebuild/worker/scripts/validate-address-catalog.mjs catalog.json
node cloudflare-rebuild/worker/scripts/build-address-catalog-sql.mjs catalog.json address-catalog.sql
```

The SQL builder enforces the expected source counts (81 provinces, 973 districts, 32,068 neighborhoods), validates all parent-child references and IDs, escapes text values, and refuses to overwrite an existing output file. The generated SQL is intended only for a fresh, isolated preview D1 database. It contains public address-catalog data only; do not include client, policy, payment, or document data. Apply only after reviewing the export source and the generated SQL.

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
