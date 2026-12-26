# Production SQL RPC, trigger-function and Storage audit — 2026-12-26

Read-only inspection of function definitions and Storage metadata in the active production project. No document contents, client rows, tokens or secrets were retrieved. No production writes were made.

## Storage inventory

| Bucket | Public | File-size limit | Allowed MIME types | Current object count |
|---|---:|---:|---|---:|
| `insurance-documents` | no | not configured | not configured | 968 |
| `cancelled-request-archives` | no | 10 MiB | `application/json` | 31 |
| `refund-proofs` | no | 4 MiB | PDF, JPEG, PNG | 0 |

The metadata query found **zero policies in the Storage schema**. This does not establish that files are publicly readable: all three buckets are marked private and current access may be via authenticated Supabase APIs/service role. Before migration, verify effective access paths and confirm whether object counts are consistent with application records. Preserve private-by-default behavior in R2 by keeping the bucket inaccessible directly and serving downloads only through authenticated, scoped handlers or short-lived signed URLs.

Object counts are a point-in-time metadata snapshot and may change during normal production use.

## Token and cleanup RPCs

- `if_document_copy_auth(token)`: hashes the supplied token with SHA-256, then atomically marks a matching, unexpired, unused token as used. A token cannot be consumed twice.
- `if_document_copy_candidates()`: selects only eligible copies for requests whose status transitioned to `policy_available` at least 48 hours ago. It checks request/document relationships, prepared/adopted/deleting states, path prefixes, size (1–10,000,000 bytes), Storage metadata size and ETag, and multiple references that would prevent deleting a source.
- `if_document_copy_claim()`: claims at most 20 candidates with row locks and `SKIP LOCKED`, setting a lease/state to prevent concurrent cleanup.
- `if_document_copy_check(source,target,request,bytes)`: rechecks that the source is still an eligible leased item and the lease is less than five minutes old.
- `if_document_copy_finish(...)`: only accepts a pending path and matching request in deleting state; if marked removed, it verifies the source object no longer exists; records an idempotent cleanup log and updates preparation state.
- `if_document_copy_result(token,result)`: records the result only for a consumed token not already finished.
- `prepare_document_copy(source,final,request)`: restricts source to `pending/`, final path to the request UUID prefix, rejects path traversal, and records preparation rows idempotently.

**Migration implication:** the Worker must not merely copy the Edge Function's file loop. It must preserve the SQL eligibility predicate, one-time token consumption, lease/claim behavior, race rechecks, exact byte comparison, cleanup log, and no-delete-on-error policy. Any R2 delete must wait until these safeguards have been tested against fixture objects.

## Cancelled archive RPCs

- `consume_cancelled_archive_token(token)`: SHA-256 hashes the token and atomically consumes only an unused, unexpired token.
- `claim_cancelled_archives()`: claims up to five queued requests that are still cancelled; expired leases older than 15 minutes can be reclaimed; uses `FOR UPDATE SKIP LOCKED`.
- `cancelled_request_snapshot(id)`: returns a snapshot only for a cancelled request, including its client and related payments, refunds, documents, policies, renewals, activity logs, notes, workflow/payment decision operations, notification outbox, reminders and relevant partner submission operations.
- `finalize_cancelled_archive(id,snapshot,path,sha256)`: acquires short write locks over related tables, rejects changed snapshots, validates the expected archive path/hash and existence of the archive object, records archive/file indexes, and only then removes the eligible refund rows, related partner submission operations and cancelled request.
- `dispatch_cancelled_archives()` / `queue_weekly_cancelled_archives()`: queue cancelled requests, issue a short-lived hashed token and invoke the archive Edge Function using `pg_net`.

**Migration implication:** archival is a multi-system transaction across PostgreSQL and object storage. D1 cannot atomically commit with R2, so the Worker port must retain the two-phase design: create and verify immutable archive object, then transactionally revalidate snapshot and finalize database state. Failures must preserve the request and retry safely. Do not implement a direct delete after upload without verification.

## Other trigger-function behavior verified

- `accounting_rate_history_trigger()`: inserts the old cost-rate values into immutable history when rate-defining fields change; records the actor from transaction-local `app.accounting_actor`.
- `adopt_prepared_document()`: locks the preparation record; rejects expired/deleting preparations and mismatched request IDs; marks a valid preparation adopted.
- `capture_insurer_request()`: captures a snapshot after insert/change/delete in `insurer_request_events`.
- `enforce_nationality_request_cost()`: rejects new nationality pricing references because that pricing mode is retired; validates retained legacy quote/cost invariants.
- `guard_client_refund_history()`: refund history is permanent except a documented first void; deletion is permitted only via the verified cancelled-archive path.
- `guard_refunded_payment()`: blocks changes to key payment fields when a non-voided refund exists.
- `insurer_business_code_immutable()`: prevents changing an established insurer business code.
- `nationality_rate_immutable()`: disallows update/delete of historical nationality rate rows.
- `prevent_archived_request_id_reuse()`: rejects reuse of a request ID that exists in the cancelled archive index.

These definitions are source evidence for porting behavior. Recheck function dependencies, callers, grants and tests before implementation; this document is not a migration script.

## Remaining gates

1. Inventory grants and execute privileges for relevant RPCs; function definitions alone do not reveal the complete caller surface.
2. Compare all live migration ledger entries with repository SQL files and explain the unmatched cleanup migrations.
3. Prepare a D1 schema and explicit application transaction contracts for each RPC/trigger behavior.
4. Add fixture tests for cleanup token replay, lease expiry, concurrent claims, file mismatch, archive snapshot races, archive upload failure, refund immutability and archived ID reuse.
5. Reconcile counts and checksums after a secure export, before any cutover.

No domain D1 schema was applied. No R2 bucket, production setting, DNS record, Edge Function or production data was changed.
