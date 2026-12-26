# Duplicate-insurance and temporary-document cleanup parity audit

**Scope:** static review of `20261207130238_prevent_duplicate_insurance_requests.sql`, `202609170008_storage_retention.sql`, and `lib/insurance/requestWorkflow.ts` on `develop`. No live RPC execution or production mutation was performed.

## 1. Duplicate request matching is a serialized business rule

The duplicate lookup normalizes passport numbers by removing whitespace and uppercasing, and Kimlik numbers by removing non-digits. It excludes cancelled requests and matches:
- identity (passport or, when applicable, Kimlik);
- duration in years;
- a period date selected from Kimlik expiration date when `has_kimlik` is true, otherwise insurance start date.

The SQL takes transaction-scoped advisory locks for the normalized identity keys in stable sorted order before searching. This prevents two simultaneous direct/partner submissions from both passing the duplicate check, assuming all writers use these RPCs.

**Direct request behavior:** if a matching request exists but the supplied WhatsApp country code/number does not match the stored client contact after digit normalization, the RPC returns only `trackingRequired: true`, avoiding disclosure of the existing dossier. If contacts match, it returns the existing tracking details.

**Partner request behavior:** the RPC checks that the actor is an active partner, serializes a partner submission ID, and delegates existing submission-ID replays to the original RPC so its payload-conflict logic remains in force. A duplicate belonging to another partner or a direct request raises a duplicate-period error rather than returning dossier details. A same-partner duplicate returns the existing request and removes the matching draft.

### D1 parity requirements
- Make normalization and period selection explicit and identical in TypeScript/SQL; test whitespace, punctuation, case, null identity, both identities, Kimlik and passport paths.
- Use a unique/serialized transactional design. A read-then-insert without an atomic claim permits races.
- Preserve privacy differences between direct and partner submissions; never return a matched request ID/code merely because an identity number matches.
- Preserve cancellation exclusion and partner ownership checks.
- Test replay of the same partner submission ID with both identical and changed payloads.
- The PostgreSQL advisory-lock and READ COMMITTED snapshot behavior cannot be copied literally into D1. Implement a transaction-safe equivalent and test simultaneous submissions, including requests that share passport and Kimlik keys in opposite order.

## 2. Temporary document cleanup is not general document retention

The retention migration tracks temporary `document_preparations` records with states `prepared`, `adopted`, `deleting`, and `deleted`. It validates source/final path shapes, links the preparation to a request, and marks a preparation adopted when a matching document or policy record is inserted/updated.

The cleanup claim selects expired rows in batches of at most 20, excludes paths referenced by `uploaded_documents` or `insurance_policies`, and leases `deleting` rows for retry after ten minutes. The worker then calls `finish_document_cleanup` to mark supplied claimed paths deleted.

The trigger rejects adoption when the preparation is deleting/deleted, and rejects an expired preparation when it is still prepared or no longer referenced. Importantly, an unknown/untracked path is not considered a preparation candidate by this trigger; the separate cleanup query is limited to rows in `document_preparations`.

### D1/R2 parity requirements
- Preserve the two-reference guard (uploaded documents and policies), expiry checks, state machine, batch limit and lease recovery.
- Never turn this worker into a general sweep of R2 objects or into the two-day post-policy cleanup rule. Those are separate retention requirements and need their own verified eligibility rules.
- Make cleanup completion conditional on the exact paths that were claimed and are still in `deleting`; never let a stale worker mark a newer lease complete.
- R2 deletion and D1 state changes are not one atomic transaction. Design retries to be safe if object deletion succeeds but the DB update fails, and if a worker crashes between claim and delete.
- Preserve private-object access and validate object keys server-side. Do not trust a client-provided path as authorization.
- Existing temporary preparation rows that happen to be expired are not automatically safe to delete; re-evaluate current references and state before any operational cleanup.

## 3. What this review does not establish

- It does not prove that the live production function bodies exactly match the checked-in migration versions.
- It does not inspect the original `create_direct_request` / `create_partner_request` bodies that were renamed by the duplicate migration.
- It does not verify the scheduled cleanup worker's runtime behavior or any R2 implementation.
- It does not authorize data deletion or object migration.

## 4. Minimum tests before cutover

1. Concurrent direct submissions for the same normalized passport and period.
2. Concurrent partner submissions for the same identity and period from the same partner and from different partners.
3. Direct duplicate with mismatched WhatsApp returns no dossier identifier.
4. Cancelled request does not block a new request.
5. Same submission ID with changed payload remains a conflict.
6. Cleanup does not claim referenced documents, including a policy reference without an uploaded-document row.
7. Cleanup lease expiry can recover a crashed worker without allowing a stale worker to finalize a new lease.
8. Object deletion succeeds but D1 finalization fails; retry is harmless.
9. Preparation adopted concurrently with cleanup claim is not deleted.
