# D1 parity contract matrix — source migration review — 2026-12-27

## Purpose and scope

This document turns the existing production catalog audit and source SQL review into an implementation checklist for the Cloudflare Worker + D1 rebuild. It is not executable DDL. Source reviewed on `develop`: accounting integrity, atomic price-grid writes, atomic payment decisions, and document workflows. Production metadata was inspected read-only. No production writes, exports of customer rows, Cloudflare deployments, DNS changes, or secrets changes were performed.

## Verified contracts to preserve

| Domain | Source behavior / invariant | D1 implementation requirement | Minimum regression tests |
|---|---|---|---|
| Accounting rates | Active insurer-cost ranges cannot overlap for the same insurer, duration and effective date; age bounds and monetary values are validated. Rate changes preserve the old value in history. | Validate ranges and write them in one D1 transaction; use integer minor units or exact decimal-string arithmetic; append immutable history in the same transaction. | Adjacent ranges accepted; overlap rejected; concurrent overlapping writes cannot both commit; invalid precision/negative cost rejected; history captures prior values. |
| Accounting operations | `accounting_write` requires an actor; operation IDs are idempotency keys; reuse with a different actor/action/payload is a conflict. Company and rate changes use optimistic versions. | Persist canonical payload and result under unique operation ID; reject key reuse with a mismatched payload; compare expected version in the write transaction. | Exact retry returns prior result; altered payload conflicts; stale version fails; duplicate normalized company name fails. |
| Public and partner price grids | Source migration uses atomic multi-row changes and protects price ranges from invalid values and overlap. Production audit confirms active public/partner ranges have no-overlap constraints and optimistic snapshot revisions. | Implement shared validation for public and partner grids; check the entire resulting grid, not row-by-row only; revision check + range validation + writes must be atomic. | Valid boundary swap in one batch; overlap rejected; stale revision rejected; concurrent edits cannot produce overlap; public and partner scopes remain isolated. |
| Payment decision | `decide_payment` permits only admin/agent roles; an agent must still be assigned to the dossier. It locks the request, checks status and exact submitted-payment timestamp, and records an idempotent operation. Confirm/reject updates request, payment and activity log together. Rejection requires a non-empty reason of at most 4000 characters. | Authenticate from a verified session, derive role/actor server-side, verify current assignment, and perform conditional state transition + operation ledger + activity log in one D1 transaction. Never trust actor/role IDs from request JSON. | Unauthorized role rejected; reassigned agent rejected; stale status/timestamp rejected; reject without reason rejected; exact retry idempotent; mismatched retry conflicts; rollback leaves no partial activity/payment change. |
| Payment receipt submission | `submit_payment_receipt` checks dossier access differently for direct client vs partner; validates expected state, storage path namespace, MIME type, size (1–10 MiB), and required metadata; upserts the receipt and payment state, logs activity, records workflow idempotency, and enqueues an admin notification. | Keep private object upload and DB adoption as separate guarded phases; verify ownership/path and metadata server-side; commit DB state + idempotency + outbox atomically. | Wrong partner/client rejected; path traversal/wrong prefix rejected; invalid MIME/size rejected; retry returns original result; outbox event unique; no DB adoption when validation fails. |
| Policy adoption | Admin/agent only; agent assignment checked; optimistic dossier timestamp and allowed statuses checked; at most two annual policies; each PDF is validated; per-year policy/document rows are upserted; status becomes available only when all required years exist; direct requests may create a renewal; notification outbox event is inserted only on transition to available. | Validate every object and path before adoption; atomically upsert policy/document records, calculate completeness, update request and renewal, and enqueue one event on the state transition. | One-year completion; two-year partial then complete; duplicate year rejected; stale request rejected; repeated adoption is idempotent; no duplicate renewal/outbox; failed object verification leaves state unchanged. |
| Notification outbox | Unique event key; bounded claim batch (up to 3 in the reviewed function); lease token; attempts and retry delay; finish operation must present the matching lease token. Successful policy notification adds an activity log. | Use atomic claim/lease semantics and conditional finish; use Cloudflare Queues/Cron only after handlers are idempotent and observed. | Duplicate event rejected; expired/wrong lease cannot finish; retry backoff; max attempts honored; success logged once. |
| Storage and archive | Production audit confirms private buckets and archive/cleanup guards; archive must be verified before source deletion. Cleanup dispatch has active jobs, while payment-reminder cron is observed inactive. | R2 objects stay private behind authorization; preserve archive-copy/hash/verification-before-delete; do not activate schedules until retry, lease and timezone behavior is tested. | Hash mismatch prevents delete; copy failure preserves source; retry safe; no delete on timeout; archive token one-time; timezone and duplicate dispatch tests. |
| Auth and authorization | Current Supabase code verifies the user via Supabase Auth and uses server-side `app_metadata.role`; partner resolution uses active `partners.auth_user_id`, not client-supplied partner ID. | Before route implementation, decide and test how existing sessions/JWTs are verified by the Worker. Never accept decoded-but-unverified JWT claims. Resolve partner ownership from D1 on every protected operation. | Invalid signature, wrong issuer/audience, expired token and missing role rejected; inactive partner rejected; forged partner ID rejected; role escalation impossible. |

## Important source/production reconciliation gaps

1. Production has 16 migration-ledger entries while the source inventory has 25 SQL files; timestamp/name matches are only hypotheses until SQL bodies and installed definitions are compared.
2. The production catalog shows 10 enabled non-internal triggers. D1 does not run these triggers: each invariant must be moved into explicit service logic and covered by tests.
3. PostgreSQL GiST/range exclusion constraints and deferred range checks do not translate directly to SQLite/D1. Do not replace them with non-atomic preflight checks.
4. The production payment-reminder cron entry was observed inactive. Do not turn it on by default during migration.
5. Current Worker implementation remains infrastructure-only (`/health`, `/ready`, CORS and 404 fallback). These contracts are not yet implemented as business routes.

## Readiness gates before an executable D1 domain schema

- [ ] Verify the installed live definitions against source SQL for each RPC/trigger/constraint above.
- [ ] Decide verified-session compatibility (existing Supabase access tokens vs an explicit session bridge); document key rotation, issuer/audience and revocation behavior.
- [ ] Build a canonical D1 schema with explicit foreign-key delete actions, unique/partial indexes and migration ledger.
- [ ] Implement transaction helpers and concurrency/idempotency tests before route wiring.
- [ ] Import a complete, authorized data export into an isolated staging D1/R2 environment and verify row counts, relationships, hashes and business invariants.
- [ ] Obtain explicit approval before production cutover; keep current production and DNS untouched until then.

## Evidence links

- [Production constraints/indexes/schedules audit](PRODUCTION-CONSTRAINTS-INDEXES-SCHEDULES-AUDIT-2026-12-26.md)
- [Production migration-ledger reconciliation](PRODUCTION-MIGRATION-LEDGER-RECONCILIATION-2026-12-26.md)
- [D1 table/column mapping manifest](CLOUDFLARE-D1-TABLE-COLUMN-MAPPING-2026-12-27.md)
- [Schema parity next review](CLOUDFLARE-SCHEMA-PARITY-NEXT-REVIEW-2026-12-27.md)

## Safety statement

This is a review artifact only. It does not alter production, customer data, Supabase settings, Cloudflare resources, DNS, or secrets.
