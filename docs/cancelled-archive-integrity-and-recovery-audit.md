# Cancelled-request archive integrity and recovery audit

**Scope:** static review of `lib/archives/read.ts` and the cancelled-request status path on `develop`. This is not a live storage test.

## Archive reader invariants

- Archive objects are downloaded from the configured private archive bucket using the service client.
- The reader verifies the downloaded bytes against the SHA-256 digest stored in the archive index before parsing JSON.
- The manifest must be version 1 and its snapshot request ID must equal the index row ID.
- Financial archive rows are read from `cancelled_request_archives`, filtered to `has_financial = true`, ordered by ID and fetched with the shared paginated row collector.
- Missing archive-index schema errors (`42P01`, `PGRST205`) are treated as compatibility with deployments predating the archive migration. Other errors fail closed.
- Financial archives are loaded in batches of five. The parsed archive manifest is cached for one hour.
- Merging archived and live rows is ID-based; an archive row is appended only when its ID is not already present in live data.

## D1/R2 migration requirements

1. Keep the archive bucket private and preserve hash verification before parsing or exposing archived content.
2. Preserve manifest version validation and the invariant that the index ID and embedded request ID match.
3. Do not treat missing archive metadata as an empty archive in all cases. Preserve the narrowly scoped legacy-schema compatibility behavior, while surfacing real storage, integrity and parse failures.
4. Preserve live/archive deduplication by stable primary key so a partially archived dossier is not double-counted in reports.
5. Keep financial archive reads bounded and avoid loading an unbounded number of large manifests concurrently.
6. Define cache invalidation explicitly when an archive is finalized or corrected; the current reader caches for up to one hour.
7. Keep archive metadata and object deletion separate from ordinary document retention. Cancelled dossier archives are a recovery/accounting artifact, not temporary upload copies.

## Cancellation and audit trail

The status route rejects cancellation when the policy is already available and when the dossier is already cancelled. Otherwise it updates only if the stored status still matches the status originally read, and applies agent ownership in the mutation query. Activity logging occurs after the state change; a logging failure is recorded but does not reverse a completed cancellation.

For D1, preserve conditional status transitions and agent ownership at write time. Decide deliberately how to guarantee the cancellation event is recorded: the current best-effort log can leave a successful state change without its activity row. If changing this behavior, use a transactional outbox or equivalent rather than an uncoordinated second write.

## Gaps not resolved by this review

- The archive writer/finalizer and token-consumption code were not available at the inspected paths, so their full state machine, retry behavior, and object cleanup are not verified here.
- This review does not prove the live archive bucket contents match database index rows.
- No archive was downloaded, modified or deleted by this review.

## Cutover tests

- Corrupted bytes / wrong SHA-256 are rejected.
- Manifest version mismatch and request-ID mismatch are rejected.
- Missing index table compatibility is limited to the known schema-missing errors.
- A real object-download or JSON parse error fails closed.
- Live and archived records with the same ID appear exactly once.
- Concurrent cancellation versus policy availability cannot overwrite the newer status.
- Archive finalization retries safely after partial object or index writes.
