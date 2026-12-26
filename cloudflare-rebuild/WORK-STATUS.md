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
- Read-only SQL supplement to inventory foreign keys, enum values, extensions, exclusion constraints, sequences and aggregate Auth counts; it is designed to export metadata/counts, not individual customer records.
- Source export runbook covering schema-only export, local/private handling, consistent snapshots, storage reconciliation, and stop conditions before D1 design.
- Local CSV manifest reconciliation utility and tests to compare source/target table row counts, missing tables, and incomplete inventory scopes. The utility now rejects ambiguous `scope_complete` values instead of silently interpreting them as incomplete; a regression test covers this case. GitHub Actions includes the reconciliation tests, but the latest commit's workflow result is not yet available.
- Worker unit tests for health/readiness, missing bindings, CORS, unknown routes, unsupported methods, and cache headers.
- GitHub Actions workflow to run the Worker unit tests with Node.js 24.
- Empty CSV templates for data inventory, storage objects, application/database relationships, authentication inventory, and migration validation evidence; they contain headers only, no production data.

## Validation evidence
- Four checked-in schema fixtures were fetched from `develop` and parsed: 16 represented tables, 170 distinct table/column pairs, no declared type/format conflicts, and no required-property omissions in the fixtures. This is partial fixture coverage, not the complete production schema.
- Worker unit tests passed in GitHub Actions (7 tests; dedicated workflow run 3, commit `6d21e481`).
- The repository-wide `Code checks` workflow passed on commit `6d21e481` (run 593), including lint, typecheck, and the existing project test suite.
- A later `Code checks` run passed on status-document commit `61fe3183` (run 597). This confirms repository checks on that commit; the two newly added CSV templates were added after it and are data-only templates.
- The Worker TypeScript entrypoint was adjusted to avoid depending on Cloudflare global type declarations in the repository-wide TypeScript configuration. Cloudflare binding types still need to be restored/validated in the Worker-specific toolchain before implementation expands.

## Not implemented yet
- Complete production schema parity or executable domain migrations.
- Auth migration and account/password/session compatibility.
- R2 object copy, reconciliation, private signed-download routes, and restore test.
- Public request, tracking, partner, admin, accounting, payments, refunds, notification, and Skyline APIs.
- Production data export/import, reconciliation, preview regression, verification, or DNS/deployment cutover.

## Next blocking input
A complete, verified, read-only export of the source schema and data inventory is still required to build safe D1 migrations. The CSV templates under `cloudflare-rebuild/templates/` are blank inventory forms, not evidence of an export. The authentication manifest must contain aggregate counts and behavior notes only: never put passwords, access/refresh tokens, session cookies, raw customer identifiers, or personal data into GitHub. The new SQL supplement has not been executed against production; it is a reviewed query template, not an export result.

## Safety
No production environment, database, storage, credentials, DNS, or deployment was changed. The current site still depends on its existing backend. Do not represent the Cloudflare rebuild as live or complete.
