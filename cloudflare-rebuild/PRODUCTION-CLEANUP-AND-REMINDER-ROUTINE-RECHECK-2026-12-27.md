# Production routine and scheduler recheck — 2026-12-27

## Scope

Read-only inspection of deployed PostgreSQL routine definitions and `cron.job` metadata for the production-only document-copy cleanup migrations and payment-reminder scheduler extension. No customer rows, document bytes, tokens, or secret values were queried. No production writes or external provider requests were made.

## Verified deployed routines

### Temporary document-copy cleanup

The following deployed routines exist in `public`:

- `if_document_copy_candidates()`: returns metadata for eligible source/target copies only when the request's transition to `policy_available` is at least 48 hours old. It checks the document-preparation records, expected pending/final path patterns, matching object size and ETag, document/policy/refund/archive references, and references embedded in draft/submission/workflow/outbox JSON. The source object is limited to 1–10,000,000 bytes.
- `if_document_copy_claim()`: claims up to 20 candidates using row locks with `SKIP LOCKED`; only prepared, unleased rows are claimed and moved to the deleting state.
- `if_document_copy_check(source, target, request, bytes)`: rechecks candidate eligibility and requires a current deleting lease.
- `if_document_copy_auth(token)`: stores only a SHA-256 token hash and marks an unused, unexpired token as used. The raw token is not stored by this routine.
- `if_document_copy_dispatch()`: avoids overlapping unfinished, unexpired cleanup tokens; creates a short-lived token record and invokes the guarded Edge Function through `net.http_post`. The token is sent only in the request body; this audit did not retrieve token values or make the request.
- `if_document_copy_finish(source, request, bytes, removed)`: validates the pending-path prefix and deleting state, confirms the object is absent when removal is reported successful, records a cleanup outcome, and releases the lease.
- `if_document_copy_result(token, result)`: finalizes a token record only after the token was used and the operation has not already been finalized.

The generic `claim_document_cleanup()` routine separately selects expired preparation rows in batches of 20, skips paths still referenced by uploaded documents, policies, or cancelled archives, and reclaims stale deleting leases after 10 minutes. `finish_document_cleanup(paths)` only marks rows deleted when they remain in the deleting state.

### Payment reminder scheduler

The deployed `claim_payment_reminders(p_since)` routine selects requests created since the supplied lower bound and at least 15 minutes earlier, still in `waiting_payment`, without an existing reminder and with a resolvable recipient. It locks candidates with `SKIP LOCKED`, limits each claim batch to three, and uses a unique conflict-safe insert to mint claim tokens. `payment_reminder_recipient(request)` additionally checks that no payment or payment-receipt upload exists and that partner-origin requests belong to active partners.

## Scheduler state observed

| Job | Schedule | State | Interpretation |
|---|---|---|---|
| `if-sigorta-completed-document-copy-cleanup` | Every 5 minutes | Active | Dispatches the guarded completed-document-copy cleanup routine. |
| `if-sigorta-payment-reminders` | Every minute | Inactive | Calls the app cron endpoint using a bearer secret fetched from Vault at runtime. Do not reactivate during migration work. |

The reminder routine and scheduler are distinct: the SQL claim routine exists, but the observed scheduled HTTP dispatch job is inactive. This is consistent with prior findings and is not evidence that reminders are currently being sent by that cron job.

## D1/Worker migration implications

1. Preserve short-lived, single-use token semantics without storing raw tokens.
2. Preserve exact lease/state checks and idempotent finalization; do not implement cleanup as a broad delete.
3. Port candidate eligibility as explicit, testable predicates and recheck immediately before deleting an R2 object.
4. Keep the payment-reminder schedule disabled until a separate operational decision authorizes a replacement schedule and its delivery/monitoring path.
5. Treat PostgreSQL `SKIP LOCKED`, `net.http_post`, Vault access, and Storage object metadata as platform-specific behavior requiring explicit Worker/D1/R2 equivalents.
6. This audit does not prove that the Edge Function's complete runtime/auth behavior has been ported, nor does it authorize any cleanup or reminder execution on Cloudflare.

## Safety

This was read-only production inspection. No schema, rows, Storage objects, secrets, scheduler states, DNS, Cloudflare resources, or deployments were changed.
