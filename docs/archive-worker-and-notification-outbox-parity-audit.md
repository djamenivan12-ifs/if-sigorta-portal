# Cancelled archive worker and notification outbox: migration parity audit

**Scope:** static source review of `lib/archives/worker.ts` and `lib/notifications/processOutbox.ts` from `develop`. This is not a runtime test and no email, WhatsApp message, archive, or database record was changed.

## 1. Cancelled archive worker

### Current sequence
1. Obtain a batch from `claim_cancelled_archives`, or use the optional preview ID path.
2. Read the request snapshot through `cancelled_request_snapshot`.
3. Require the snapshot ID to match the claimed request and its status to remain `cancelled`.
4. Enumerate document paths from `uploaded_documents`, `insurance_policies`, and `client_refunds`; deduplicate by bucket and path.
5. Download each source object and calculate SHA-256.
6. Serialize a version-1 manifest containing the snapshot and attachment hashes, hash the manifest, and upload it to a deterministic `requestId/hash.json` path with `upsert:false`.
7. Download the object again and verify its hash before calling `finalize_cancelled_archive`.
8. On failure, increment the failure count and write a generic error to the queue. The request is retained for retry; client data and document paths are not logged.

### D1/R2 requirements and risks
- Preserve the snapshot/status check and finalization as a conditional operation: a request must not be treated as archived if it changed after the snapshot.
- The upload result is not checked directly before verification; the code intentionally accepts a pre-existing deterministic object only if the downloaded bytes match. Keep that recovery behavior.
- R2 object upload and D1 finalization cannot be one atomic transaction. Retrying must safely handle object-upload success followed by DB failure, and DB finalization must be idempotent for the same archive digest.
- The manifest stores attachment hashes but this worker does not copy the attachments into the archive bucket; it retains references to the source bucket/path. The source objects therefore must remain available for archive recovery unless a separately approved migration rewrites the manifest and verifies copied objects.
- `sourceFiles` enumerates only the three named tables. Before declaring the archive self-contained, check whether any other tables can reference files.
- A failure to update the queue error field is not surfaced separately in this catch path. For D1, preserve the primary failure while also emitting operational telemetry for failure to record the retry state.
- The preview path calculates and returns archive previews but skips finalization. Keep it strictly non-mutating with respect to the archive index and request state.

## 2. Notification outbox worker

### Current sequence
- Claims at most three events through `claim_notifications`.
- Processes only events carrying a database-issued lease token.
- Supports four template names: `payment_admin`, `assignment_email`, `policy_available`, and `partner_policy_available`.
- Escapes interpolated text in HTML emails.
- Uses Resend idempotency keys for the two email templates.
- Rechecks assignment recipient identity and role through Auth Admin before sending an assignment email.
- WhatsApp sends use the lease token as the event ID passed to the sender.
- Stores provider message ID or a sanitized failure through `finish_notification_result`, conditional on event ID and lease token.
- If the completion RPC fails or reports no matching lease, throws an error asking for verification before relaunch.

### D1 migration requirements
- Preserve atomic claim/lease semantics and bounded batches; do not replace them with a non-atomic SELECT followed by UPDATE.
- Preserve template allow-listing, HTML escaping, provider idempotency where supported, and completion-token checks.
- Replace Supabase Auth Admin lookups with a trusted identity source without trusting recipient email/role values embedded in a queued payload.
- Keep provider credentials server-only and never expose raw provider errors, access tokens, phone numbers, or message bodies in logs.
- Treat a provider timeout as an ambiguous outcome. Email has a provider idempotency key; WhatsApp behavior depends on the sender/provider contract and must be verified before automatic retries are enabled.
- A successful provider send followed by failed completion persistence requires reconciliation; blindly releasing and retrying could duplicate a message.
- Keep the dossier button and scheduled queue on the same provider path, as the current source intends, so their security and idempotency behavior cannot drift.

## 3. Cutover test matrix

1. Archive object upload succeeds but index finalization fails; retry verifies and finalizes exactly once.
2. Deterministic archive path already exists with identical bytes versus different bytes.
3. Request changes status between snapshot and finalization.
4. An attachment cannot be downloaded; request remains retained and retryable.
5. Preview mode performs no archive-index finalization.
6. Two outbox workers race for the same events; each event has one current lease.
7. A stale lease cannot finish an event claimed by another worker.
8. Provider accepts a message but the completion write fails; reconciliation avoids duplicate send.
9. Invalid template and missing provider credentials fail closed.
10. Assignment email is refused if the recipient email or role changed after queueing.

## Verification boundary

The worker files were inspected statically. Their SQL claim/finalization function bodies, scheduled route configuration, actual provider idempotency guarantees, and R2 behavior were not executed or validated against a live deployment. No production configuration or data was changed.
