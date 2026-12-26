# D1 entity and relationship inventory — source-derived, provisional

**Status:** discovery artifact only; not executable schema. Source reviewed: `develop` route inventory and SQL migrations. The repository's tracked `supabase/migrations` directory contains 25 incremental migrations but no complete initial schema baseline. Therefore this inventory deliberately distinguishes confirmed SQL objects from dependencies whose complete columns/constraints still require a read-only production schema export.

## Confirmed entities and relationships

| Entity / object | Evidence in tracked SQL | Relationship / invariant | D1 migration notes |
|---|---|---|---|
| `insurance_requests` | Referenced throughout; extended by quote, client snapshot, assignment, dedupe, archive, and insurer-history migrations | Main dossier; relates to client, optional partner/agent/insurer; status controls payment, policy, cost, notification and archive operations | Highest-priority core table. Need complete column list, status domain, indexes, FK actions, nullable semantics and actual production schema. |
| `clients` | Partner submission RPC, direct-request dedupe, manual policy notification | Dossier points to client; identity and WhatsApp fields used for deduplication/access checks | Sensitive personal data. Never export real identity values into Git. Determine whether snapshots are authoritative for historical requests. |
| `partners` | Drafts/submissions, pricing grids, partner request pages, notifications | Auth-linked partner; active state and actor identity validated in SQL | Preserve role linkage, active state, price ranges, and per-partner draft uniqueness. |
| Supabase `auth.users` | SQL RPCs read `raw_app_meta_data->>'role'` and partner `auth_user_id` | Role and identity gates several privileged workflows | Not a normal app table to copy blindly. Define Cloudflare auth/session/password reset and role migration separately. |
| `insurance_companies` | Withdrawals, insurer code, policy/cost history | Stable immutable `business_code`; Skyline behavior relies on code rather than mutable display name | Keep insurer IDs and historical references stable. |
| `insurance_company_withdrawals` | `202609170001_withdrawals_skyline.sql` | FK to insurer; cancellation metadata must be both null or both present; amount precision/range validated | D1 needs transactional balance checks and actor audit; avoid floating-point currency arithmetic. |
| `insurance_company_deposits` | Accounting function in withdrawal migration | Deposits contribute to available and historical insurer balance | Base table definition absent from the incremental migrations; obtain from export. |
| `insurance_nationality_rates` | Withdrawal/Skyline migration, later pricing-retirement migration | Immutable historical quote-rate rows; age-band overlap constraint; current nationality-based pricing later retired | Keep only if needed for historical/audit compatibility; do not make it the active quote engine. |
| `partner_price_ranges` | Atomic grid and bulk grid migrations | Active age bands must not overlap; unique partner + min/max range; bulk save uses revision snapshot and row-ID reuse | Recreate overlap validation in application transaction; D1 has no direct PostgreSQL exclusion constraint equivalent. |
| `insurance_policies` | Document retention and manual notification migrations | Policy year and storage path; two-year request must have both years available before notification | Preserve unique request/year invariant if confirmed by export; object path and policy metadata must reconcile. |
| `uploaded_documents` | Partner submission and retention migrations | Documents reference request; storage path ownership must match request prefix for partner submissions | Map to R2 keys with explicit metadata/state; validate content type, size, and owner on upload. |
| `document_preparations` | Storage retention migration | Prepared copy is adopted by document/policy record; cleanup is claimed in bounded batches and completed by path | Preserve preparation/adoption/cleanup state machine and idempotency. |
| `partner_request_drafts` | Partner draft migration | One row per partner; payload version, 7-day expiry; expected version prevents stale writes | Keep compare-and-swap version update and expiration policy. |
| `partner_submission_operations` | Partner draft/submission migration | Composite key partner + submission ID; same payload replays prior result, changed actor/payload conflicts | Required for idempotent submission; do not discard during migration. |
| `accounting_operations` | Accounting and withdrawal migrations | Idempotency record stores actor/action/payload/result; same operation ID with different payload is a conflict | Critical idempotency ledger. Need base DDL and retention rules. |
| `bank_settings_history` | Admin functional guards migration | Append-only snapshots of bank settings changes | Preserve actor and timestamp history; confirm source settings table shape. |
| `insurer_request_events` | Stable insurer history migration | Append-only baseline/change/delete snapshots ordered by capture time and sequence | Important accounting audit trail; ensure snapshot completeness and deterministic order. |
| `accounting_capture_metadata` | Stable insurer history migration | Singleton capture start timestamp | Carry over capture boundary and verify whether initial baseline completed. |
| `payment_decision_operations` | Atomic payment decisions migration | Idempotent decision record around payment/status transition | Need final schema and RPC semantics before translating. |
| `workflow_operations` | Document workflows, manual notification, refunds/workflow calls | Operation idempotency key + actor + payload/result | Keep uniqueness scope and conflict behavior. |
| `notification_outbox` | Document workflow, delivery tracking, manual notification | Pending/processing/sent/failed, lease token/time, provider and delivery metadata; one event can be claimed by a worker | Preserve lease fencing, callback matching and retry safety. |
| `payment_reminders` | Payment reminder migration | Claims reminder work in bounded batches; respects language and avoids ambiguous retries | Replace Postgres claim/skip-locked semantics with a D1 atomic claim pattern. |
| `client_refunds` | Client refund migration | Refund and void operations; immutable history trigger and payment guard | Preserve append-only audit semantics and balance validation. |
| `cancelled_request_archives` and related archive/queue tables | Weekly cancelled cleanup migration and follow-ons | Snapshot/files/tokens, queue lease and finalization; archive before destructive deletion; archived request ID cannot be reused | Do not activate cleanup until R2 archive integrity, restore, finance history and admin/accounting readers are proven. |
| `activity_logs` | Partner submission, request history, notification workflows | Actor/action/request history; best-effort logging on some route paths | Keep core business writes atomic; classify logs as mandatory or best-effort per source behavior. |
| `insurance_renewals` | Admin functional guards migration | Renewal action locks renewal and its request | Need full DDL, status transitions, and due-date semantics from production. |

## Relationships visible in source

- `insurance_requests.client_id → clients.id` (used by request and notification workflows).
- `insurance_requests.partner_id → partners.id` (partner-origin requests; nullable for direct submissions).
- `insurance_requests.insurance_company_id → insurance_companies.id` (historical insurer cost and balance).
- `insurance_requests.assigned_agent_id → auth actor identity` (assignment and agent-only scope; verify FK in production).
- `uploaded_documents.request_id → insurance_requests.id`.
- `insurance_policies.request_id → insurance_requests.id`.
- `partner_request_drafts.partner_id → partners.id`, cascade delete confirmed in SQL.
- `partner_submission_operations.partner_id → partners.id`.
- `insurance_company_withdrawals.insurance_company_id → insurance_companies.id`.
- `insurance_requests.nationality_rate_id → insurance_nationality_rates.id` is a historical relation introduced by a migration, but the pricing feature was later retired.
- Other foreign keys and delete actions are not inferred here where the reviewed SQL does not show their definitions.

## Transactional contracts that must survive the move

1. **Money:** represent currency as integer minor units or a carefully validated decimal-string strategy; never use binary floating-point sums for balances.
2. **Idempotency:** preserve operation IDs and payload equality checks for accounting, payments, partner submissions, refunds, and manual notifications.
3. **Concurrent state changes:** translate advisory locks, row locks and `SKIP LOCKED` into explicit D1 transactions, conditional updates, unique constraints, and lease tokens. Re-test races; a superficial SQL rewrite is insufficient.
4. **Dedupe:** normalize passport by removing whitespace and uppercasing; normalize Kimlik to digits; compare insurance duration and the source's final period-start rule; cancelled requests are excluded. Direct submissions with mismatched WhatsApp must not reveal the reused request.
5. **Historical correctness:** preserve snapshots, insurer business code, accounting event history, refund/void history and archived request IDs.
6. **Files:** reconcile metadata with R2 object keys before copying or deleting. A successful SQL export does not prove that every referenced object exists.
7. **Authorization:** translate admin/agent/partner gates into server-verified sessions and role checks; never trust a role or partner ID supplied by the browser.
8. **Notifications:** use outbox + claim lease + delivery result; do not send twice after lost HTTP responses, and do not retry ambiguous/non-retryable business conflicts automatically.

## Evidence gaps / next inputs

- The tracked migration directory has 25 incremental migrations but no initial schema baseline. Source code references alone cannot prove all columns, constraints, indexes, foreign keys, triggers, enums, policies or currently applied migrations.
- Actual production schema and migration history are still required, read-only.
- Need row counts and consistency checks for every table; sensitive row contents should remain outside repository commits.
- Need a Storage inventory listing object keys, sizes, MIME types, owning records and missing/orphaned objects; do not put passport/Kimlik files in Git.
- Need Auth user/role reconciliation with a defined secure credential/session migration strategy.
- Before any D1 domain migration, produce an export-derived schema snapshot and validate that it matches live production.

## Decision

**Do not create the full D1 domain schema from this provisional inventory.** Use this as a reconciliation checklist, then derive the executable schema from the actual production export plus final source migrations. Production remains unchanged.
