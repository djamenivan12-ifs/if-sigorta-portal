# Cross-check: duplicate prevention, reminder claim and document cleanup SQL

**Scope:** static review of migrations `20261207130238_prevent_duplicate_insurance_requests.sql`, `20261101154112_payment_reminders.sql`, and `202609170008_storage_retention.sql` on `develop`. No SQL was executed.

## 1. Duplicate prevention has two identity keys and a period key

The duplicate finder normalizes passport by removing whitespace and uppercasing; Kimlik by removing non-digits. It selects the period key from Kimlik expiry when `has_kimlik` is true, otherwise insurance start date, and also matches insurance duration. Cancelled requests are excluded. Identity advisory locks are acquired in sorted order to reduce concurrent duplicate creation.

The direct-request wrapper discloses tracking details only if the stored and submitted WhatsApp numbers match after digit normalization; otherwise it returns a generic tracking-required result. The partner wrapper verifies active partner membership and submission ID, delegates existing submission replay to the original RPC, and returns a generic duplicate error if the matching dossier belongs to another partner or is not a partner dossier.

### D1 requirements
- Replace advisory locks with a D1 transaction that serializes the normalized identity keys and period check. An application-only pre-check is insufficient.
- Use exactly the same normalization and period selection for direct and partner submissions.
- Keep cancelled dossiers excluded and preserve the WhatsApp verification boundary for direct tracking.
- Preserve same-submission replay semantics before applying the period duplicate check.
- Add concurrency tests with different passport formatting, Kimlik punctuation, both identity types, and simultaneous direct/partner submissions.

## 2. Reminder claim and recipient check

The SQL candidate claim is bounded to three requests, uses `FOR UPDATE ... SKIP LOCKED`, checks the enablement cutoff, the 15-minute delay, waiting-payment status, no existing reminder, no payment rows, no payment-receipt document, and active partner status. It inserts a single reminder row per request and returns its token. The worker rechecks recipient eligibility before sending.

### D1 requirements
- Keep claim atomic and bounded; retain the unique request key and lease token.
- Make the D1 equivalent of the recipient function read current payment and receipt state immediately before the external call.
- Preserve the language rule: partner preferred language for partner requests, request preferred language for direct requests.
- Test what happens if an existing reminder is left in `processing` after a worker crash. The current SQL has no explicit stale-processing reclaim in this migration; the worker's conservative no-duplicate policy means recovery must be designed explicitly, not assumed.
- Confirm that the actual deployed schema's definition of `payments` means any payment row blocks reminders, rather than only confirmed payments; preserve current behavior unless deliberately changed.

## 3. Temporary cleanup eligibility

The cleanup claim only considers expired preparations not referenced by `uploaded_documents` or `insurance_policies`, claims at most 20 and allows stale `deleting` leases older than ten minutes. The finish function updates rows still marked deleting.

### D1 requirements
- Add a unique claim token/lease generation so an old worker cannot finish a newer claim for the same path.
- Recheck references immediately before the R2 delete.
- Distinguish source and final preparation rows and never delete by assuming an expired preparation means both objects are unused.
- Treat a confirmed absent object as an idempotent delete only for that exact key.
- Never use this worker as a general cleanup of old uploaded documents; referenced documents are expressly excluded.

## Cutover gate

Before implementation is considered equivalent, automate tests for concurrent duplicate submissions, replay after ambiguous RPC outcomes, a stale reminder stuck in processing, reminder eligibility changing after claim, cleanup lease reclamation, and a document becoming referenced between claim and delete.

**Verification boundary:** this is static SQL review, not a runtime or production test. No data was modified.
