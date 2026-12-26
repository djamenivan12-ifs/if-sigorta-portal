# D1 business constraint parity matrix — 2026-12-27

Status: design/acceptance criteria only. This is not an executable business migration. It is grounded in the read-only production constraint/RPC audits and must be reconciled with the full source export and installed definitions before implementation.

## Hard prerequisites

- [ ] Obtain and validate a consistent, read-only schema + data inventory export, without placing personal data, tokens, cookies, or secrets in GitHub.
- [ ] Reconcile the 16-entry production migration ledger with the 25 source SQL files and inspect exact installed function/trigger definitions.
- [ ] Decide and test verified-session compatibility. Never trust caller-supplied actor or partner IDs.
- [ ] Build the domain schema only after those prerequisites are closed. No D1 production database or data import is authorized by this document.

## Required invariants and D1 strategy

| Domain | Production invariant observed | D1/Worker implementation requirement | Acceptance tests required |
|---|---|---|---|
| Request status | Status is constrained to draft, waiting_payment, payment_review, payment_confirmed, policy_preparation, policy_available, payment_rejected, cancelled | CHECK constraint plus explicit server-side transition graph; conditional updates include expected previous status | Invalid status rejected; illegal transition rejected; concurrent conflicting transition has one winner |
| Request identity / duplicate | Normalized passport or Kimlik lookup excludes cancelled requests; same insurance period is deduplicated | Canonical normalization function + indexed lookup; create-or-reuse in one transaction; cancelled exception explicitly preserved | Same identity and period reuses; different period allowed; cancelled behavior matches source; concurrent duplicate submissions produce one active request |
| Duplicate disclosure | Tracking details are returned only when normalized WhatsApp contact matches | Keep privacy gate in service logic; don't return request ID/code/status/price on identity-only match | Same passport + different phone returns only generic reused/tracking-required result; equivalent normalized phone succeeds |
| Client/address FKs | Client address IDs reference provinces, districts and neighborhoods | SQLite foreign keys enabled on every connection; preserve optional client address IDs and reject broken references | Invalid province/district/neighborhood references fail; valid hierarchy succeeds |
| Payments | One payment per request; method/status/amount checks; payment updates restricted when non-voided refund exists | UNIQUE request_id; CHECK constraints; conditional update in same transaction as refund-state check | Second payment fails; negative/invalid amounts fail; protected payment fields cannot change while refund is active |
| Refunds | Positive two-decimal amount, confirmed payment, actor/admin check, proof ownership, aggregate refunds cannot exceed collected amount; void retains history | Integer minor units or validated decimal strings; transaction with conditional writes/retry; append void metadata, never delete refund history | Over-refund rejected; exact replay idempotent; conflicting ID replay rejected; concurrent partial refunds cannot exceed collected amount; void replay idempotent |
| Policies | At most one policy per request and policy year; year limited to 1 or 2 | UNIQUE(request_id, policy_year), CHECK policy_year IN (1,2) | Duplicate year rejected; year 3 rejected; separate years accepted |
| Uploaded documents | At most one document per request/document type; type constrained to known values | UNIQUE(request_id, document_type); CHECK on document_type; private R2 ownership/path validation in Worker | Duplicate type rejected; unknown type rejected; cross-request path rejected |
| Renewals | One renewal per request; status constrained to pending/contacted/interested/renewed/declined | UNIQUE(request_id), CHECK status; preserve nullable renewed_request_id FK | Duplicate renewal rejected; invalid status rejected; valid renewed request FK accepted |
| Pricing ranges | Active public/partner ranges may not overlap; PostgreSQL GiST/range exclusion unavailable in D1 | Validate overlap and write atomically; use serialized transaction/retry strategy, not a preflight query outside the write transaction | Adjacent non-overlap ranges accepted; overlapping active ranges rejected; inactive-range behavior matches source; concurrent overlapping inserts cannot both commit |
| Insurer cost rates | Active cost-rate ranges may not overlap; historical rate rows are immutable/append-only | Atomic overlap validation; immutable history via restricted service operations and audit; exact decimal representation | Overlap rejected under concurrency; history update/delete rejected; existing request keeps referenced rate snapshot |
| Accounting operations | Replay key compares actor, action and payload; deposits/withdrawals validate balances and history | Unique idempotency key; canonical payload hash; integer minor units; transactionally verify actor/action/payload and resulting balance | Exact replay returns prior result; conflicting replay rejected; concurrent withdrawals cannot overdraw; balances reconcile |
| Bank settings | One active setting; optimistic compare-and-swap; history snapshot in same transaction | Unique active-setting guard or singleton row; expected-version conditional update plus history insert in one transaction | Stale update returns conflict; concurrent edits do not overwrite; history and current setting commit together |
| Notification outbox | Event key idempotency; leases require exact token; provider acceptance distinct from delivery/read | Unique event key; conditional lease-token finalization; bounded retries and explicit delivery states | Duplicate event suppressed; stale token cannot finalize; provider accepted isn't marked delivered absent callback; callback ordering is idempotent |
| Archive/retention | Cancelled archive verifies copies and hashes before deletion; document cleanup requires eligible status/age, token claim and exact-byte checks | Two-phase archive and hash reconciliation; no source deletion before verification; claim-token state machine; bounded batch sizes | Missing/hash-mismatched copy prevents deletion; replay safe; failed cleanup preserves source; only eligible objects are claimed |
| Authentication / scope | All 44 public tables had RLS enabled; roles from verified app metadata; partner from active partners.auth_user_id | Worker verifies session/JWT cryptographically or uses reviewed bridge; resolve role and partner server-side; every route applies explicit scope | Missing/invalid/expired token denied; forged role denied; inactive partner denied; partner A cannot read/write partner B; caller-supplied actor ID ignored |

## D1 implementation notes

1. SQLite/D1 has no PostgreSQL trigger runtime, btree_gist exclusion constraints, pg_cron, pg_net, or direct equivalents for all installed extension functions. Translate each invariant into explicit Worker logic and D1 transactions/conditional writes.
2. Enable and verify foreign keys for every relevant database connection and migration test. Do not rely on a single migration-time PRAGMA as a substitute for runtime verification.
3. Do not use JavaScript floating-point arithmetic for money. Prefer integer minor units after validating the source's two-decimal semantics, or exact decimal strings if source precision requires them.
4. Avoid INSERT OR REPLACE for business rows: SQLite REPLACE can delete then insert and may violate audit/history expectations.
5. Do not activate scheduled jobs until handler parity, idempotency, observability and retry behavior are tested. In particular, the inspected payment-reminder cron entry was inactive; do not reactivate it automatically.
6. Do not add speculative UNIQUE constraints or assume source defaults/columns. Match live constraints, migration history and source code first.

## Current implementation boundary

The Worker currently implements health/readiness and read-only address catalog endpoints only. The address catalog migration is not evidence of business-schema parity. No business D1 schema, customer-data import, R2 copy, Cloudflare deployment, or DNS cutover is performed by this matrix.

## Source audit references

- PRODUCTION-CONSTRAINTS-INDEXES-SCHEDULES-AUDIT-2026-12-26.md
- PRODUCTION-BUSINESS-RPC-AUTH-AUDIT-2026-12-26.md
- PRODUCTION-RPC-STORAGE-AUDIT-2026-12-26.md
- PRODUCTION-RLS-TRIGGERS-EDGE-AUDIT-2026-12-26.md
- PRODUCTION-MIGRATION-LEDGER-RECONCILIATION-2026-12-26.md
