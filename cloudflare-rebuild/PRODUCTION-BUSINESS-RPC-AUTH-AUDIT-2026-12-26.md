# Production business RPC and authorization audit — 2026-12-26

Read-only inspection of installed PostgreSQL function definitions and routine grants. No production writes, document reads, or customer-row exports.

## Direct request creation and deduplication

`create_direct_request(p_request_id, p_client, p_existing_client_id, p_request, p_documents)` is not SECURITY DEFINER and has a fixed `search_path`. It calls `find_same_insurance_request`; on a match, it returns only `success/reused/trackingRequired` unless the normalized stored WhatsApp country code and number match the submitted contact. Only then does it return request ID/code and selected status/pricing fields. The no-match path delegates to `create_direct_request_before_period_dedup`.

**Porting contract:** preserve the atomic create-or-reuse behavior, identity normalization and period matching, and especially the privacy gate that prevents disclosure of tracking credentials and dossier details to a person who knows only the passport/Kimlik. Test same identity/different WhatsApp, normalized phone equivalence, cancelled request reuse, and concurrent duplicate submissions.

## Refund recording and voiding

`record_client_refund`:
- checks that `p_actor` is an admin in `auth.users.raw_app_meta_data.role`;
- validates positive two-decimal amount, Istanbul-local date, method, reason/reference lengths, and actor/request-scoped proof path;
- locks the payment row so concurrent partial refunds serialize;
- treats an exact replay of the same refund ID and values as idempotent but rejects conflicting reuse;
- requires a confirmed payment and valid confirmation timestamp;
- rejects aggregate non-voided refunds exceeding the expected collected amount;
- records a refund linked to the payment's request.

`void_client_refund` also verifies admin role and a reason, locks the payment and refund, and treats an already-voided refund as an idempotent result. Voiding records actor, timestamp and reason rather than deleting history.

**Porting contract:** D1 transaction must lock/serialize through a conditional write or transaction retry strategy; keep amounts as integer minor units or validated decimal strings, never binary floating point. Preserve audit history and verify the actor against the authenticated server-side session, not merely a caller-supplied UUID. Proof paths must be checked against private R2 metadata and request/refund ownership.

## Bank settings

`save_bank_settings` verifies the actor is an admin, serializes concurrent changes, performs optimistic concurrency checking against the expected previous beneficiary/bank/IBAN, validates fields, updates the single active record, and inserts a history snapshot in the same transaction. Conflicting edits return a conflict rather than silently overwriting another administrator's change.

**Porting contract:** retain compare-and-swap semantics, single-active-setting invariant, audit snapshot, and one transaction for setting + history. Avoid returning or logging IBAN values unnecessarily.

## Payment reminders

`claim_payment_reminders(p_since)` claims at most three requests per call. Eligible requests must have been created since the supplied cutoff and at least 15 minutes ago, remain in `waiting_payment`, have no prior reminder claim, and have a valid recipient. It uses row locks/skip-locked and inserts an idempotent request-keyed claim with a token.

`payment_reminder_recipient(p_request)` returns a recipient only while the request remains `waiting_payment`, is at least 15 minutes old, has no payment row or payment-receipt document, and is direct-source or belongs to an active partner. Direct requests use client contact/language; partner requests use partner contact/language.

The database cron job that called the site reminder endpoint is currently inactive. Do not enable it automatically. Before implementing a replacement, confirm intended operating state, source of the cron secret, locale fallback, retry policy and notification delivery outcome tracking. Preserve the claim token/idempotency rules so concurrent schedules cannot send duplicate reminders.

## Grants and execution boundary

For the inspected RPCs, `information_schema.routine_privileges` showed EXECUTE granted to `service_role` and `postgres`; no anon/authenticated EXECUTE grants were returned for those routines. The inspected routines were not marked SECURITY DEFINER. This is an important authorization boundary: the replacement should expose business operations only through the authenticated Worker, with explicit session validation, admin checks and partner scoping. Do not expose the old service-role model to browsers or ship service credentials to clients.

## Still unresolved

- The inspected query did not return a function named `save_partner_price_grid` or `submit_partner_request`; determine actual deployed routine names and whether the routes implement those operations directly or through different RPCs.
- Fetch the complete trigger/RPC dependency graph and routine grants for all relevant functions.
- Verify the live auth role source and session semantics before translating Supabase Auth to the chosen Cloudflare auth model.
- Add deterministic tests for conflict/replay, concurrent refund sums, duplicate request disclosure, bank setting compare-and-swap and reminder double-claim.
- Do not implement D1 domain schema until migration-ledger and live-definition reconciliation are complete.

No production database, Storage, scheduler, Edge Function, Cloudflare resource or DNS was changed.
