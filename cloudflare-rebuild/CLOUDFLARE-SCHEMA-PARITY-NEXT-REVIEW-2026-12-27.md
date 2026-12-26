# Cloudflare migration — schema parity review (2026-12-27)

## Scope

Read-only comparison of the production schema inventory, the production migration-ledger reconciliation, and selected source SQL migrations on `develop`. This review does not query business-row contents and does not change Supabase, D1, R2, DNS, or production deployment.

## Confirmed schema facts

- Production inventory contains 44 public tables and roughly 42,205 reported rows. Counts are approximate and are not a transactional snapshot.
- The generated production TypeScript schema snapshot describes PostgreSQL-facing types; it is not a D1 schema and must not be used as one.
- Every inventoried public table has RLS enabled. D1 has no equivalent PostgreSQL RLS runtime, so authorization must be enforced by every Worker handler and tested as an explicit access matrix.
- Three private Storage buckets were inventoried: `insurance-documents` (968 objects), `cancelled-request-archives` (31), and `refund-proofs` (0). Counts can change.
- The existing D1 SQL file `worker/migrations/0001_control_plane.sql` is intentionally only a control-plane schema. It is not the 44-table business schema.

## Source migration semantics reviewed

| Source migration | Important behavior to preserve in D1 |
|---|---|
| `202609130001_accounting_integrity.sql` | Atomic accounting writes, rate value validation, case/space-normalized insurer-name uniqueness, append-only rate history, and active rate range non-overlap. PostgreSQL uses advisory locks, trigger and GiST exclusion constraints. |
| `202609170001_withdrawals_skyline.sql` | Withdrawal cancellation consistency, positive two-decimal monetary amounts, nationality tariff ranges and immutable tariff rows; Skyline tariff ownership is checked rather than assumed. |
| `202609170002_price_grid_atomic.sql` | Snapshot-based optimistic concurrency, bounded batch size, duplicate-ID checks, valid values and non-overlapping active age bands. PostgreSQL uses table locks and deferred GiST exclusion constraints. |
| `202609170003_payment_decisions_atomic.sql` | Actor role checked from trusted Auth metadata, agent assignment check, request/payment row locking, operation-key idempotency, payload equality on retries and state/submission timestamp validation. |
| `202609170004_document_workflows_atomic.sql` | Idempotent workflow operations, unique notification event keys, leased outbox delivery, and server-side validation for payment receipt submission. |
| `202609170005_partner_submission_drafts.sql` | Partner identity resolved against trusted Auth linkage and active partner state, idempotent submission IDs, immutable request/client snapshots, and strict document count validation. |
| `202609170006_stable_insurer_history.sql` | Immutable insurer business code, append-only insurer request event history and initial baseline capture. |

## D1 implementation implications

1. **Authorization:** implement a central session verifier and role/partner resolver before exposing business routes. Never trust a role, actor ID, or partner ID supplied by the browser. Existing Supabase Auth session compatibility remains an explicit design gate.
2. **Transactions and idempotency:** every state-changing workflow must have an operation key and compare the original actor/payload on retry. Use D1 transactional batches where supported and add race-oriented tests; do not assume PostgreSQL row/advisory locks transfer to SQLite.
3. **Price/rate overlap:** validate ranges and write them in the same transaction. Add tests for adjacent boundaries, overlapping intervals, simultaneous edits and rollback on conflict. Define whether ranges are inclusive to match PostgreSQL's `int4range(...,'[]')` and `int8range(...,'[]')` behavior.
4. **Money:** choose integer minor units or rigorously validated decimal strings for persisted money. Do not silently store financial values as binary floating-point values.
5. **History and audit:** replace trigger-enforced immutable histories with explicit service-layer writes in the same transaction as the source mutation. Deny direct unaudited writes by routing all writes through trusted Worker code.
6. **Notifications and cron:** implement lease tokens, retry bounds, idempotency, and Europe/Istanbul schedule semantics. The production audit states the payment-reminder cron entry was inactive at audit time; do not assume it currently runs.
7. **Private documents:** R2 objects must remain private. Archive and cleanup flows require guarded one-time tokens, lease claims, exact size/hash verification and no deletion after any verification error.

## Production migration ledger — unresolved differences

The production ledger contains 16 entries; the source inventory lists 25 SQL migration files. Three production entries have no direct filename in the earlier source inventory, and multiple apparent matches differ in timestamp. Names and ordering do not prove equivalence. Compare full SQL bodies and installed live definitions before writing D1 migrations. No source migration is considered production-applied solely because a similarly named file exists.

## Recommended implementation order

1. Freeze an explicit per-table schema manifest from the live metadata: columns, nullability, defaults, primary/foreign keys, unique/check constraints, indexes and delete/update behavior.
2. Reconcile the migration ledger by SQL semantics and live definitions; mark each invariant as implemented, replaced, or intentionally retired.
3. Implement and test the authentication/session compatibility layer.
4. Generate D1 DDL only after the above manifest is reviewed; add SQLite-compatible checks and indexes, then run migrations against a disposable D1 database.
5. Implement business handlers in dependency order (reference geography → clients/requests → documents/payments/policies → partners/pricing → accounting/audit/outbox/archives).
6. Produce metadata-only source/target manifests and a separately secured, verified data-transfer procedure. Never commit personal data, document bytes, access tokens or secrets.
7. Require full parity tests, data reconciliation, R2 object verification, rollback rehearsal and explicit user approval before any production cutover.

## Current gate status

- Worker baseline/security tests: passed on run 22 for commit `e13fe85e817e2e37d508c56594970621c1b86f9f`.
- Repository-wide Code checks: was still in progress at the last inspection; outcome not yet confirmed.
- Complete D1 business schema: not implemented.
- Full production data export and R2 transfer verification: not available.
- Production/DNS/Cloudflare deployment: unchanged; no cutover authorized.
