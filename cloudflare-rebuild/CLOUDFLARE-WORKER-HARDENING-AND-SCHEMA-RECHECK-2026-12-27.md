# Cloudflare Worker hardening and schema recheck — 2026-12-27

## Change committed

Worker entrypoint now rejects requests that explicitly supply an `Origin` header not present in `ALLOWED_ORIGINS`, returning HTTP 403 with `origin_not_allowed`. Requests without an Origin header remain usable for server-to-server health checks, and allowed origins retain the existing credentialed CORS behavior.

Commit: `eff54bd6df40709905a9535cce5bc60183d803e3`.

This is a source-level change only. It has not been deployed and must be covered by Worker tests before any deployment.

## Rechecked production schema and migrations

- Queried the Supabase migration ledger again: 16 deployed migration records.
- Rechecked live public table/column/relationship metadata through the Supabase table inventory. The schema includes 44 tables, RLS enabled on all 44, and high-value constraints such as unique payment-per-request, one policy per request/year, constrained request states, document types, and notification delivery states.
- `insurance_requests` carries critical workflow state and insurer-cost attribution fields: status, source, partner, selected insurer, actual insurer cost, cost-rate ID, nationality rate ID, start/end dates, client snapshot, and submission fingerprint.
- `notification_outbox` supports unique event keys, leases, attempt counters, provider IDs, and delivery states including `delivery_delayed`, `bounced`, `complained`, and `suppressed`; the Worker must not reduce this to a simple sent/failed flag.
- Production migrations and source filenames still differ. Name similarity alone is not sufficient to produce a safe import or D1 schema.

## Current limitation

The current Worker directory does not yet contain a Worker-specific package manifest or test suite at the expected paths. The main project has an extensive Supabase/PostgreSQL regression suite, but those tests do not validate a D1 implementation. A Worker test harness and D1 migrations need to be established before a domain route is marked complete.

## Next steps

1. Add a Worker-native test harness for CORS, health/readiness, and method handling.
2. Build a schema translation matrix for all 44 tables, preserving primary keys, foreign keys, uniqueness, checks, and status domains.
3. Create D1 migrations in dependency order and run them against a local D1-compatible SQLite engine.
4. Implement trusted auth/role/partner scope and idempotency before domain writes.
5. Continue API-route enumeration and compare every source route with the Worker parity matrix.

## Safety

No production rows were exported, no production DDL or data was changed, and no Worker deployment, DNS change, or secret modification occurred.
