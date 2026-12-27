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
