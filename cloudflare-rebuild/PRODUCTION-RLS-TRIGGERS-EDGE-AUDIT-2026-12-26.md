# Production RLS, triggers and Edge Function audit — 2026-12-26

Source: read-only metadata and deployed Edge Function source retrieved from the active Supabase production project. No business rows were selected, and no production configuration or data was changed.

## RLS policies

The public schema reports 22 policies across 44 tables. All 44 tables have RLS enabled, but RLS enabled alone does not mean a table has an explicit policy. The visible policy set falls into three groups:

- **Public read-only reference data:** provinces, districts, neighborhoods; active insurance prices.
- **Authenticated agent profile scope:** `agent_profiles` SELECT is limited to `auth.uid() = user_id`.
- **Service-role-only operational tables:** accounting capture metadata, bank history, cancelled archive files/queue/tokens/archives, refunds, document preparations, IF document cleanup logs/tokens, insurer event ledger, notification outbox, partner drafts/submissions, payment-decision operations, reminders and workflow operations.

The application must not recreate the service-role policies as public or partner-accessible routes. In the Worker architecture, server-side authentication and role/partner scoping must be enforced explicitly in each handler; D1 has no native Supabase RLS equivalent.

The following public-read policies must be preserved intentionally: provinces, districts and neighborhoods are readable by anon/authenticated users; insurance prices are readable only when `active = true`. No other public-table policy was returned in the metadata query. Verify any route-specific access that currently depends on the Supabase service role before designing the replacement.

## Triggers to preserve as explicit invariants

10 non-internal public-schema triggers were returned:

| Table | Trigger | Required behavior to preserve |
|---|---|---|
| `client_refunds` | `guard_client_refund_history` | Refund history protection against mutation/deletion. |
| `insurance_companies` | `insurer_business_code_immutable` | Business code immutability. |
| `insurance_cost_rates` | `accounting_rate_history` | Preserve prior cost-rate values in history on change. |
| `insurance_nationality_rates` | `nationality_rate_immutable` | Prevent updates/deletes of historical nationality rate rows. |
| `insurance_policies` | `adopt_prepared_policy` | Verify/adopt prepared policy document. |
| `insurance_requests` | `capture_insurer_request` | Capture request state changes to the insurer event ledger. |
| `insurance_requests` | `enforce_nationality_request_cost` | Validate nationality-based request cost. |
| `insurance_requests` | `prevent_archived_request_id_reuse` | Prevent reuse of archived request IDs. |
| `payments` | `guard_refunded_payment` | Protect payment rows when refunds exist. |
| `uploaded_documents` | `adopt_prepared_upload` | Verify/adopt prepared uploaded document. |

This table maps trigger names to likely responsibility from their names and calling points. Exact semantics must be verified from each trigger function body before implementation; do not treat this summary as a replacement specification.

## Deployed Edge Function findings

### `if-document-copy-cleanup` (active, version 1)
- Accepts POST only; requires the configured Supabase URL to match the expected project.
- Reads a JSON `token`, validates its shape, then calls `if_document_copy_auth`.
- Claims work through `if_document_copy_claim`; checks path scope, size bounds, downloads source and target, compares exact bytes, rechecks eligibility with `if_document_copy_check`, removes source only after checks, and records result/finish state.
- This is a guarded destructive cleanup pipeline. Reimplementation must preserve token validation, bounded paths, byte equality, state recheck, finish bookkeeping and fail-closed behavior. A Worker/R2 rewrite must not delete source objects until a separate dry-run and recovery test has passed.

### `if-retention-cleanup` (active, version 2)
- Current code always returns HTTP 410 and says cleanup is disabled because of storage quota restrictions.
- Do not assume retention cleanup currently runs. Preserve this disabled behavior until the intended replacement has a cost-safe, tested policy and explicit rollout.

### `archive-cancelled-requests` (active, version 2)
- Accepts POST only, validates a one-time token through `consume_cancelled_archive_token`, then calls the archive worker.
- The worker claims queued requests; confirms the request is still cancelled; snapshots the request; downloads relevant uploaded documents, policies and refund proofs; creates a SHA-256 manifest; uploads with `upsert:false`; downloads and verifies the stored archive bytes; and only then finalizes archival.
- Failed requests remain in the queue with a generic error and are intended to retry. A preview ID bypasses the queue claim and returns a preview rather than finalizing. Preserve this separation and never delete the original dossier or its files before archive verification and database finalization.

All three Edge Functions have platform JWT verification disabled. Their current code relies on their own checks (two use one-time token RPCs). This is not proof of an unauthenticated vulnerability, but it makes token/RPC guards mandatory parity requirements.

## Critical index/constraint findings

The public index inventory includes non-portable PostgreSQL behavior that D1 cannot copy verbatim:
- GiST range indexes enforcing or supporting age-range overlap rules on insurance and partner prices/costs.
- Expression indexes for normalized passport and Kimlik identifiers, including active/non-cancelled request filtering.
- Partial unique indexes, including one active bank setting and unique notification provider IDs when present.
- Case/trim-normalized uniqueness for insurance company names.
- Unique idempotency keys for outbox events and partner submissions.

D1 equivalents must be expressed as tested constraints, normalized columns, transaction-safe checks or application-level serialization as appropriate. A naive index conversion could silently break pricing-grid overlap prevention, duplicate-request detection, notification idempotency or accounting integrity.

## Required next gate

1. Fetch exact definitions for the 10 trigger functions and critical RPCs used by the above functions.
2. Inspect Storage bucket policies and the bucket/object inventory without reading document contents.
3. Reconcile live migration ledger against repository SQL files.
4. Only then draft executable D1 domain schema and port handlers. Do not export personal records or change production during this gate.
