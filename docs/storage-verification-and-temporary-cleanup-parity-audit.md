# Storage upload verification and temporary-document cleanup: D1/R2 parity audit

**Scope:** static inspection of `lib/security/verifyStoredDocument.ts`, `lib/insurance/prepareDocumentCopy.ts`, and migration `202609170008_storage_retention.sql` on `develop`. No storage object or database row was changed.

## Current upload verification

- Storage metadata is looked up by folder and exact filename.
- Files must exist, have a positive size, and be no larger than 10 MiB.
- The object is downloaded and its byte length compared with metadata.
- The first eight bytes are inspected with `detectDocumentType`; PDF-only mode is available.
- Preparation is recorded through the `prepare_document_copy` database function before the final copy in the partner request route.

### D1/R2 requirements
- R2 does not provide Supabase Storage's `list/download/copy/remove` API. Replace these with explicit object-head/get/put/delete operations and retain server-side authorization.
- Do not trust a user-provided MIME type, filename, or size. Continue checking actual bytes and enforce the size cap before buffering/downloading large objects.
- Confirm that the file-signature detector covers all allowed formats and handles malformed/truncated files; the caller must compare detected MIME and actual size to the declared values.
- Keep object keys bound to the authenticated partner, upload session, document type and request ID. Never accept an arbitrary R2 key from the browser.
- Avoid logging raw document paths, personal data, or file content.

## Temporary-document state machine in SQL

The migration creates `document_preparations` with states `prepared`, `adopted`, `deleting`, and `deleted`. It records source/final paths, request ID, expiry and a lease timestamp.

- `prepare_document_copy` only accepts pending source paths and final paths prefixed by the request UUID, rejects path traversal markers, and inserts both source and final preparation records.
- Triggers on `uploaded_documents` and `insurance_policies` adopt a matching preparation under row lock and reject preparations already deleting/deleted, wrong request IDs, and certain expired preparations.
- `claim_document_cleanup` claims at most 20 expired paths, skips objects referenced by either uploaded documents or policies, and uses `FOR UPDATE SKIP LOCKED`; a stale deleting lease can be reclaimed after 10 minutes.
- `finish_document_cleanup` marks only currently deleting rows as deleted.

## Important parity caveats

1. **Two storage systems, no shared transaction.** R2 deletion and D1 state changes cannot be atomic. Keep the claim/lease protocol and make delete retries idempotent. Mark `deleted` only after the object deletion is confirmed, and handle already-absent objects as successful only after verifying the intended key.
2. **Source and final paths have different roles.** The migration records both paths, so the R2 cleanup implementation must deliberately decide which object each preparation row represents. Never infer that a source and its final copy can both be deleted just because one preparation expired.
3. **Referenced means retained.** The SQL explicitly excludes paths referenced by `uploaded_documents` or `insurance_policies`. Preserve this check in D1 and re-check immediately before deletion. A precomputed list is not a deletion authorization.
4. **The trigger is part of the write contract.** D1 has no PostgreSQL triggers. Application/RPC replacements must ensure adoption and request insertion are atomic in the same D1 transaction, with the same request ownership and expiry checks.
5. **Authorization must move with the function.** The preparation table is inaccessible to anon/authenticated roles and its RPCs are service-role-only. Do not expose equivalent D1 operations directly to a browser.
6. **Lease recovery needs tests.** Concurrent cleanup workers must not claim the same live lease. A worker that finishes after its lease was reclaimed must not overwrite the newer worker's state; use a lease token or compare the exact claimed lease timestamp/token on completion.
7. **The SQL expiry check has state-specific behavior.** Expired `prepared` rows are rejected; expired `adopted` rows are rejected only if neither upload nor policy references the path. Preserve this behavior intentionally or document a reviewed business-rule change.

## Required migration tests

- Wrong request UUID or non-pending source key is rejected.
- A source key with traversal segments is rejected.
- An adopted object referenced by an upload or policy is never cleaned.
- Two cleanup workers cannot claim the same active lease.
- An expired lease can be recovered without allowing the stale worker to finalize.
- Object deletion succeeds but D1 completion fails; retry remains safe.
- D1 marks a path deleted only after a confirmed R2 deletion.
- A missing object is handled idempotently without deleting a different key.
- Browser clients cannot claim, adopt, or finalize cleanup work.
- Actual file signatures and byte length must match the accepted type/metadata.

## Verification boundary

Static review only. The cleanup cron route and the deployment schedule were not located in this inspection; the claim/finish SQL was read, but not executed. No R2 bucket or D1 database has been provisioned or modified as part of this audit.
