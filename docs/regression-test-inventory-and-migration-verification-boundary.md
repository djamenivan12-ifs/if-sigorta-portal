# Regression-test inventory and migration verification boundary

**Scope:** static inspection of `package.json`, `tests/regression.test.cjs`, `tests/payment-reminders-api.test.cjs`, `tests/payment-reminders.test.cjs`, and `tests/cancelled-archives.test.cjs` on `develop`. Test files were read but the test commands were not executed during this audit.

## Existing verification structure

The package scripts define:
- `lint`: ESLint.
- `typecheck`: Next type generation followed by TypeScript without emitting output.
- `test`: `tests/regression.test.cjs`.
- `check`: lint, typecheck, regression tests, then focused SQL/API suites for accounting, price grids, payment decisions, document workflows, refunds, direct-request deduplication, RPC conflicts, payment reminders, WhatsApp template setup, partner bulk prices, request-period deduplication, and cancelled archives.

The focused scripts use a mixture of Node's test runner, CommonJS test files, and PGlite SQL execution. This is useful migration evidence because several behaviors are tested against SQL migration definitions rather than only mocked UI behavior.

## Concrete behaviors represented in inspected tests

### General regression suite
- Invalid calendar dates and insurance-age edge cases.
- Inclusive age-range overlap and inactive historical ranges.
- Valid/invalid webhook HMAC signatures.
- PDF, PNG and JPEG content signatures; rejection of HTML masquerading as PDF.
- Complete pagination and fail-closed behavior when a page fails.
- Legacy/current activity action normalization.
- Renewal ownership, allowed state transitions, concurrency conflicts and no-op behavior.
- Notes input validation and authentication failures before database access.
- Request-context reducer behavior for replacing a dossier, preserving cancellation credentials, and receipt selection.
- Stored document size/type validation.
- Document download authorization before signing, missing-document behavior, private/no-store redirect, and admin access.

### Payment reminder tests
The API test mocks service calls and WhatsApp delivery to exercise authentication, disabled-by-default activation, recipient recheck, send success, and failed send recording. The PGlite SQL test loads `supabase/migrations/20261101154112_payment_reminders.sql` and checks the 15-minute threshold, no backlog beyond the configured window, duplicate claim prevention, receipt/payment/cancellation exclusions, partner-active checks, language/phone selection, recipient recheck, and restricted permissions.

### Cancelled archive tests
The inspected test file exercises archive merge deduplication and worker behavior, including failure/conflict paths. The broader package test suite also includes SQL and API archive tests. Exact full coverage cannot be concluded from the script list alone.

## Migration implications

1. Treat the current suite as a baseline to port, not as proof that a D1/R2 implementation is equivalent.
2. Preserve tests for authorization before object signing, request/partner ownership, conditional transitions, pagination failures, and content-signature validation.
3. Replace PGlite/PostgreSQL-specific assumptions with D1 integration tests where semantics differ. In particular, test concurrent claims, transaction boundaries, uniqueness, conditional updates, and error mapping using the actual D1 runtime or a compatible test environment.
4. For R2, add tests for exact-key authorization, missing objects, metadata/byte-size mismatch, invalid signatures, partial uploads, retry after ambiguous failure, and orphan cleanup. Keep cleanup separate from database row deletion until ownership/reference checks succeed.
5. Keep API tests distinct from SQL tests: a database function passing does not prove the HTTP route enforces authentication, role, scope, headers, and error handling.
6. Add an explicit migration parity suite that runs the same business scenarios against the current Supabase implementation and the proposed D1 implementation, comparing observable results without using production personal data.

## Verification status

- **Static inspection only.** The contents of the named tests and package scripts were reviewed.
- No claim is made that `npm run check`, any individual test, build, lint, or typecheck passed in this turn.
- No live provider, production database, storage bucket, or customer record was accessed by running tests.
- No production data, schema, application code, or deployment was changed.

## Readiness conclusion

The repository has a meaningful regression-test foundation, including SQL-backed tests and authorization checks. A migration should not be approved solely because the existing suite passes: the same invariants need to be exercised against the actual D1/R2 implementation, and the test run must be recorded with environment and commit details.
