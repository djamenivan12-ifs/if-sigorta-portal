# IF Sigorta Cloudflare API — isolated preview foundation

This Worker exposes health/readiness and public address catalog endpoints. An opt-in preview-only admin insurer-list route uses D1 authentication and accounting data. No account issuance, customer data, business mutations, or production traffic are enabled.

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
- `GET /ready` returns 503 until D1 and R2 are reachable and all required foundation migrations (`0001_control_plane` through `0010_public_price_ranges`) are recorded in `schema_migrations`. Migrations 0007 and 0008 make insurer rate history, accounting operations, and idempotency bindings append-only.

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


## Protected preview insurer list (migration 0009)

- `GET /api/admin/accounting/insurance-companies?limit=100&afterId=...` is disabled by default. It is only reachable when `APP_ENV=preview` **and** `ENABLE_PREVIEW_ADMIN_READS=true`.
- The route accepts only a 256-bit random lowercase hexadecimal bearer token, whose SHA-256 digest exists in `auth_sessions`. It reads current account activation and role from `auth_identities` on each request. No plaintext credentials are persisted. Sessions have a maximum lifetime of 24 hours; deactivation or role change revokes existing sessions.
- The endpoint returns the source GET fields (`id,name,is_active,updated_at`) and a bounded cursor (1–500 records). Missing/expired/revoked credentials are 401; non-admin roles are 403. All writes remain unavailable.
- This is an isolated verification foundation, not a login system: no existing identities/passwords have been imported, no token issuance/reset endpoint is implemented, partner ownership is not implemented, and the UI still uses its existing backend. Keep the feature flag false on any shared preview until identity enrolment and real D1 tests are complete.
- Run the local regression suite with synthetic SQLite records. Never use real client identities or credentials as fixtures.

## Private R2 migration primitive

`src/r2-migration.ts` implements an internal, non-routed, write-once object copy for an approved export. It checks manifest byte length and SHA-256 against the source bytes, derives a deterministic namespaced R2 key from the source bucket and hashed path, uses the R2 conditional put (`If-None-Match: *`) plus SHA-256 integrity check, and verifies the stored bytes after upload. A replay succeeds only if the existing destination matches the manifest. An object conflict or provider error stops migration; it never overwrites or deletes any object.

The current bounded implementation accepts up to 10 MiB per object and up to 4 MiB for refund proofs. Larger objects need a reviewed streaming/multipart migration path; they must not be silently skipped or truncated. The mapping from the legacy bucket/path to the derived key must be retained in the protected migration manifest and used when implementing document access. The adapter does not expose any HTTP downloads, change bucket access policy, or enable scheduling/deletion. Its tests use an in-memory provider double, not a live R2 bucket. See Cloudflare's Workers R2 API reference: https://developers.cloudflare.com/r2/api/workers/workers-api-reference/.

## Public price quote (migration 0010)

The source public price calculator reads `insurance_price_ranges` (not the legacy `insurance_prices` table), ignores nationality, and uses a calendar-year age in Europe/Istanbul. Migration 0010 creates the active price grid in integer minor units, preserves age bounds and timestamps, and rejects overlapping active age bands. The source's deferred multi-row boundary swap is not yet ported, so admin price-grid writes remain disabled.

`GET /api/insurance/price` returns the retired-grid empty response; `POST /api/insurance/price` accepts bounded JSON containing birthDate and duration (1 or 2), returns age, duration, price and availability, and never exposes insurer costs. It is disabled unless APP_ENV=preview and ENABLE_PREVIEW_PUBLIC_QUOTE=true. No actual tariffs are seeded. The existing frontend is untouched, and public routing must stay disabled until the real grid is exported with explicit approval, reconciled, and preview runtime tests pass.
