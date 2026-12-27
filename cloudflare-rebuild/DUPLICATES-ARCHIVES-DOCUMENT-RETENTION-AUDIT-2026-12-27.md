# Duplicate requests, cancelled archives and document retention — 2026-12-27

## Scope and safety

This is a read-only audit of live PostgreSQL definitions for the Cloudflare rebuild. It does not apply DDL, inspect customer rows, download documents, or modify scheduled jobs, storage, DNS, or production data.

## 1. Direct-request duplicate fingerprint

The live `direct_request_fingerprint(p_client, p_request)` function computes a SHA-256 fingerprint from normalized client and request fields. It includes:

- Client name components, birth date, gender, nationality and address catalogue/text fields.
- WhatsApp country code and digits-only phone number.
- Passport number uppercased with whitespace removed.
- Whether a Kimlik is used; if so, normalized Kimlik number and expiry date.
- If Kimlik is not used, insurance start date.
- Insurance duration.

Normalization details matter: many client fields are trimmed, whitespace-collapsed and uppercased; phone/Kimlik values discard non-digits; passport discards whitespace and uppercases. D1 must reproduce these rules exactly before comparing fingerprints. Avoid relying on a JavaScript object stringification that differs from PostgreSQL JSON serialization; define a canonical serialization and test known input vectors across both runtimes.

Live index `direct_request_recent_fingerprint` is a non-unique index over `(submission_fingerprint, created_at DESC)` for direct requests whose status is not cancelled. It accelerates duplicate checks; it is not itself a uniqueness constraint. Duplicate prevention therefore depends on the application/transaction path and must be recovered and tested separately. Cancelled requests are intentionally excluded from this active duplicate search.

Additional indexes normalize Kimlik digits and passport numbers for non-cancelled requests. These are lookup aids, not proof that either identifier is globally unique. Preserve the accepted product rule: duplicate decision is based on the defined client/request fingerprint and active status, not an invented global passport uniqueness rule.

## 2. Cancelled-request archive state machine

Observed tables and constraints:

- `cancelled_archive_queue`: one queue row per request ID, with queue timestamp, lease timestamp, attempt count and last error.
- `cancelled_archive_tokens`: stores token hashes, expiration and one-time-use timestamp; the raw token is not stored.
- `cancelled_request_archives`: archive ID, request code, unique storage path, SHA-256 digest and financial-data indicator.
- `cancelled_archive_files`: records each archived document object by archive ID, bucket and storage path; indexed for bucket/path lookup.
- Trigger `prevent_archived_request_id_reuse`: rejects creating a request with an ID already present in the archive index.

Observed queue/dispatch behavior:
- The weekly queue operation inserts cancelled request IDs with conflict-ignore semantics.
- Dispatch drops expired token records and removes queued requests that are no longer cancelled.
- Claims are bounded to five queue items, ordered by enqueue time, and use leases with a 15-minute stale-lease threshold.
- A one-time token expires after five minutes and is passed to the archive worker over an HTTPS function request.
- Finalization takes short write locks across the request and related financial/document/history tables to close races, with a three-second lock timeout.
- Finalization checks the queue row, regenerates the current snapshot, requires an exact snapshot match, validates a lowercase 64-character SHA-256 and the expected archive path, and confirms the archive object exists in the archive bucket before indexing it.
- It indexes referenced document paths, deletes refund rows only after the archive index exists (a narrow exception to the normal permanent-refund-history guard), removes partner submission operation rows for the request, then deletes the cancelled request. The remaining request-linked children follow their configured FK deletion behavior.

The versioned snapshot includes the cancelled request, its client, payments, refunds, uploaded documents, policies, renewals, activity logs, request notes, workflow operations, payment decision operations, notification outbox, payment reminders, and matching partner submission operations. Snapshot generation is a critical compatibility boundary: D1 must preserve its version and all financially/materially relevant children, including deterministic ordering.

## 3. Document preparation cleanup

Observed `document_preparations` has a primary key on `storage_path`, lifecycle states `prepared`, `adopted`, `deleting`, and `deleted`, an expiry timestamp, and a partial retention index on `(expires_at, created_at)` for rows not yet deleted.

The claim operation:
- Selects expired rows that are not deleted.
- Reclaims `deleting` leases only after ten minutes.
- Excludes any path still referenced by `uploaded_documents`, `insurance_policies`, or archived file references in the `insurance-documents` bucket.
- Claims at most 20 rows and marks them `deleting` with a lease timestamp.

The finish operation marks claimed paths `deleted` and clears the lease. It does not itself prove that object deletion succeeded; the Worker must only finish a path after the storage provider confirms the deletion (or a deliberate, idempotent not-found result).

Important distinction: this preparation cleanup is not the same policy as deleting passport/Kimlik/payment-proof copies after an insurance becomes available. The latter must be audited from its own live function, edge-worker and schedule definitions before any retention behavior is ported.

## 4. Cloudflare/D1 implementation requirements

1. Reimplement the fingerprint with canonical test vectors for normalization, optional Kimlik/start-date fields, Turkish characters, null/empty values and stable serialization.
2. Perform duplicate detection and request insertion in one transaction; re-check active status under the same transaction. A prior read followed by an unguarded insert is race-prone.
3. Preserve the cancelled exclusion, archive ID non-reuse rule and archive uniqueness constraints.
4. Make queue claims atomic and lease-based; define bounded retries, stale-lease recovery, poison-item reporting and idempotent archive finalization.
5. Write and verify the archive object before the database finalization transaction; verify digest/path/object existence and snapshot equality before deleting source rows.
6. Never delete source documents while a live upload, policy, refund proof, or archive index references the object. Keep bucket identity in the reference key.
7. Make the archive snapshot versioned, deterministic and complete. Preserve payment/refund history in the archive before applying any exceptional deletion path.
8. Translate cleanup into a Cloudflare scheduled/queue workflow only after retry, object-not-found, lease-expiry, concurrency and audit-log tests pass. Do not create or change production schedules during the rebuild.
9. Keep the preview gate closed until real preview D1/R2 resources exist and are verified. These findings are not authorization to run a production cleanup or archive.

## 5. Outstanding verification

- Recover the live duplicate-prevention trigger/function body and compare it to the repository migration source; the fingerprint and index alone do not prove full behavior.
- Inspect the exact live definitions and schedules for verified temporary-copy cleanup, policy PDF retention, and archive worker error handling.
- Compare these behaviors with tracked migrations and deployed edge-function source before writing D1 schema or Worker routes.
- Validate archive snapshot parity against synthetic fixtures; no production archive files or customer rows were read in this audit.


## 6. Follow-up verification: deployed Edge Functions and cleanup guards

Read-only inspection of the currently deployed Edge Function source found:

- `archive-cancelled-requests` is active and uses a one-time database token. It claims a batch, reads the versioned snapshot, downloads every referenced uploaded document, policy PDF and refund proof, hashes each source object, writes a JSON manifest to the archive bucket, downloads the written object again to verify its digest, then calls finalization. On failure it records a generic error and leaves the dossier for retry. A prior archive upload is accepted only after its bytes match the expected hash.
- The archive finalizer verifies that the supplied archive object exists and that the current snapshot still matches. Source document paths are indexed by bucket and path before the cancelled dossier is removed. This order must be preserved in D1/R2.
- `if-document-copy-cleanup` is active. It accepts a one-time token, claims at most 20 candidates, checks that source and target are within expected paths and size bounds, downloads both objects and compares bytes, rechecks the candidate through the database, deletes the source only after the byte comparison succeeds, and calls a guarded finish function. A failed check returns the item to a blocked/retry state rather than marking it deleted.
- `if-retention-cleanup` currently responds HTTP 410 with an explicit message that cleanup is disabled due to a storage-quota restriction. Do not re-enable or replace it as part of the migration without a separate approved retention plan.
- The generic `document_preparations` cleanup and the verified temporary-copy cleanup are separate flows with different guards. Keep them separate in the target design.
- The database functions for temporary-copy cleanup require a candidate in `prepared` state, a fresh `deleting` lease, expected source/request/size tuple, and post-delete verification that the source object no longer exists. A unique cleanup-log key on source path makes recording idempotent.

## 7. Remaining duplicate-prevention gap

The live trigger inventory for `insurance_requests` did not expose a dedicated duplicate-prevention trigger. The fingerprint function and its non-unique index are confirmed, but the full request-creation transaction/Edge Function that checks the fingerprint is not yet established by this catalog query. Do not claim the duplicate rule is fully reproduced until that caller is found in repository and deployed function source, and its race behavior is covered by tests.

## 8. Next safe implementation work

- Identify the deployed request-creation entrypoint that calls `direct_request_fingerprint` and compare it to the tracked repository version.
- Recover schedule metadata only for inventory purposes; do not edit or trigger production schedules.
- Build synthetic tests for matching normalized fingerprints, cancelled-request exclusion, concurrent duplicate submissions, archive retries after upload-but-before-finalize, snapshot mutation between read and finalize, source-document byte mismatch, and cleanup lease expiry.
- The cleanup function currently disabled with HTTP 410 remains disabled; target migration should represent this as a guarded, explicitly disabled workflow until the owner approves a replacement policy.


## 9. Live request-creation RPCs recovered from PostgreSQL catalog

The live catalog query located the database-side entrypoints and the exact period-deduplication helper. This closes the previous gap at the database-function level; repository parity and executable race tests are still outstanding.

### Direct requests

- `create_direct_request(p_request_id, p_client, p_existing_client_id, p_request, p_documents)` first calls `find_same_insurance_request(p_request)`. If a matching non-cancelled request exists, it reuses that request rather than creating another. Before returning its tracking details, it compares normalized WhatsApp country code and phone against the stored client. If they differ, it returns only a tracking-required response and does not disclose the request code or dossier details.
- If no period/identity match is found, it delegates to `create_direct_request_before_period_dedup`. That function calculates `direct_request_fingerprint`, takes a transaction-scoped advisory lock keyed by that fingerprint, then searches direct, non-cancelled requests created in the preceding ten minutes. It can compare either the stored fingerprint or recompute the fingerprint from the stored client snapshot and request. It only reuses a candidate when required passport/Kimlik documents are present. Otherwise it validates client identity, inserts the client/request/documents and activity log within the same transaction.
- `find_same_insurance_request` normalizes passport (uppercase, whitespace removed) and Kimlik (digits only). It obtains transaction-scoped advisory locks for the supplied identity keys in stable sorted order, then searches across request sources for a non-cancelled request with the same insurance duration and same period key. The period key is Kimlik expiry when `has_kimlik` is true, otherwise insurance start date. A match is based on passport OR Kimlik identity plus duration and period, not on the full client fingerprint.
- Because the period helper searches both direct and partner requests, the broader identity/period rule takes precedence over the ten-minute direct fingerprint fallback.

### Partner requests

- `create_partner_request` validates that the authenticated actor is a partner linked to the active partner record. It serializes a given partner/submission pair with a transaction-scoped advisory lock and preserves replay handling for the same submission ID.
- It then calls `find_same_insurance_request`. If a matching request belongs to a different source or partner, it raises a duplicate error rather than returning that other dossier. If it belongs to the same partner, it returns the existing request summary and clears the matching draft. Otherwise it delegates to `create_partner_request_before_period_dedup`.
- The before-period partner RPC checks submission replay against the same actor and payload; changed payload or actor fails closed. It validates client identity and document path/type rules, creates the request and uploaded-document rows, writes an activity log, and records the idempotent partner submission operation.

### D1 parity requirements refined

1. Implement both layers distinctly: (a) identity + insurance period + duration duplicate matching across active direct/partner requests, and (b) the direct-request recent fingerprint fallback. Do not collapse these into one rule.
2. Lock all supplied identity keys in a deterministic order and keep duplicate search plus creation in a single transaction. The direct fingerprint fallback also needs a transaction-scoped lock.
3. Preserve the ten-minute window only for the fingerprint fallback; do not accidentally apply that window to the broader identity/period match.
4. Preserve cross-source behavior: direct requests may return a tracking-required response if WhatsApp does not match; partner requests must not reveal another partner's dossier and must fail with a duplicate error.
5. Preserve cancelled-request exclusion and document completeness checks. Replays of partner submission IDs must still reject changed actor/payload.
6. Add synthetic concurrency tests for two simultaneous submissions with the same passport, same Kimlik, different identity keys, same period but different duration, cancelled prior request, direct-vs-partner collision, same-partner replay, and mismatched WhatsApp.

The catalog inspection reads function definitions only; it did not execute these RPCs or inspect customer records. These are production behavior findings, not evidence that the Cloudflare Worker implements them yet.


## 10. Tracked SQL source cross-check

The repository contains the two relevant migrations and their wrapper functions:

- `20260930135042_direct_request_deduplication.sql`: creates the SHA-256 form fingerprint, a partial non-unique recent-fingerprint index, and the original direct-request transaction. It uses a transaction-scoped advisory lock keyed by fingerprint, searches the preceding ten minutes, requires a passport and (when applicable) both Kimlik sides before reusing a recent candidate, and inserts the client, request, document rows and activity log in one database transaction.
- `20261207130238_prevent_duplicate_insurance_requests.sql`: adds normalized passport/Kimlik lookup indexes and `find_same_insurance_request`, then wraps direct and partner request creation with the broader identity/period check. It locks normalized identity keys in stable order, compares insurance duration and the appropriate period date, and excludes cancelled requests.
- `20261207131257_weekly_cancelled_request_cleanup.sql` and `20261207132558_activate_weekly_cancelled_archives.sql`: the source defines the archive queue, deterministic version-1 snapshot, archive-first finalizer and scheduled dispatch. The activation migration schedules a weekly queue and a ten-minute dispatcher. This is source evidence only; the live retention cleanup described earlier remains explicitly disabled and no schedule was modified by this work.

This cross-check confirms that the key logic exists in tracked SQL source. It does not by itself prove that every live function is byte-for-byte identical to these migration definitions; the production-only migration ledger entries and effective deployed definitions remain a separate reconciliation task.

## 11. Acceptance matrix for the future D1 implementation

These are required tests, not tests claimed to have run:

| Synthetic scenario | Required result |
|---|---|
| Same normalized passport, same period and duration; first request active | Prevent second active dossier; apply direct/partner source-specific response rules |
| Same Kimlik digits despite punctuation/spaces; same expiry and duration | Detect duplicate |
| Same identity and period but different insurance duration | Do not classify as duplicate under this rule |
| Same identity and duration but different period | Do not classify as duplicate under this rule |
| Matching prior dossier is cancelled | Ignore it for duplicate matching |
| Same direct form submitted twice inside ten minutes, identity/period rule has no match | Fingerprint fallback may reuse only a complete eligible dossier |
| Same direct form after ten minutes, with no identity/period match | Recent fingerprint fallback alone must not reuse it |
| Passport and Kimlik both supplied, concurrent requests | Lock both keys in stable order; avoid deadlock and duplicate creation |
| Direct request collides with another partner's request and WhatsApp differs | Return tracking-required response only; never expose request code or dossier fields |
| Partner collides with a different partner's dossier | Fail closed with a duplicate error; disclose no foreign dossier |
| Same partner resubmits same submission ID and identical payload | Return idempotent existing result |
| Same submission ID is replayed with changed actor or payload | Reject replay |
| Archive object uploaded, finalization interrupted, retry starts | Verify existing object bytes/hash and safely retry finalization |
| Request/child data changes between snapshot and finalization | Reject finalization; keep source records |
| Temporary-copy source and target differ by one byte | Do not delete source or mark cleanup complete |
| Cleanup lease expires during worker interruption | Reclaim safely without allowing a stale worker to finalize another lease |

### Implementation boundary

Do not build a superficial fingerprint-only D1 check and call it parity. The period/identity check and the ten-minute direct fingerprint fallback are different rules with different time windows and response behavior. Implement them only after the D1 request/client/partner schema, verified authentication, transaction strategy and archive/document ownership checks are ready.
