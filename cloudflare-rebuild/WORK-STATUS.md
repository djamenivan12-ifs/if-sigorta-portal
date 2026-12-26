# Rebuild status

## Implemented in the isolated branch
- Cloudflare Worker entrypoint with `/health` and `/ready`.
- Explicit origin allowlist for CORS (no wildcard credentials).
- Preview-only D1 and R2 binding placeholders.
- Minimal control-plane migration ledger.
- Cutover safety gates and local validation checklist.
- Non-destructive schema fixture contract validator for four checked-in fixtures.
- API route parity checklist with security, data, accounting, notification and IF AUTO acceptance criteria.
- Written inventories for API scope, current auth behavior, D1 domain groups and migration prerequisites.
- Worker unit tests for health/readiness, missing bindings, CORS, unknown routes, unsupported methods, and cache headers.
- GitHub Actions workflow to run the Worker unit tests with Node.js 24.

## Validation evidence
- Four checked-in schema fixtures were fetched from `develop` and parsed: 16 represented tables, 170 distinct table/column pairs, no declared type/format conflicts, and no required-property omissions in the fixtures.
- The fixture validation script is committed; it has not yet been confirmed as executed successfully in CI or from a local checkout.
- Worker unit tests have passed in GitHub Actions (7 tests in the dedicated Worker workflow, run 51959239169).
- The repository-wide `Code checks` workflow failed on the earlier commit because ESLint rejected three CommonJS `require()` imports in the schema validator. A targeted ESLint directive was committed afterward; the full workflow has not yet been confirmed green on that fix.
- The Worker itself has not yet been type-checked, run locally, or deployed to Cloudflare preview.

## Not implemented yet
- Complete production schema parity or executable domain migrations.
- Auth migration and account/password/session compatibility.
- R2 object copy, reconciliation, private signed-download routes, and restore test.
- Public request, tracking, partner, admin, accounting, payments, refunds, notification, and Skyline APIs.
- Production data export/import, reconciliation, preview regression, verification, or DNS/deployment cutover.

## Safety
No production environment, database, storage, credentials, DNS, or deployment was changed. The current site still depends on its existing backend. Do not represent the Cloudflare rebuild as live or complete.
