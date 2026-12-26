# File signature and payment-reminder worker parity audit

**Scope:** static inspection of `lib/security/fileSignature.ts` and `app/api/cron/payment-reminders/route.ts` on `develop`. No message was sent and no database row was changed.

## File signature detector

The detector accepts:
- PDF by the five-byte `%PDF-` prefix.
- PNG by its eight-byte signature.
- JPEG by the three-byte `FF D8 FF` prefix.

This is a format-signature check, not a full file integrity or malware scan. It is useful as one layer, but it does not prove a file is safe or well-formed.

**D1/R2 parity:** retain the byte-signature checks and the 10 MiB limit, verify the actual object length, and avoid trusting client MIME metadata. Keep downloads bounded and add tests for truncated files, invalid signatures, and declared-versus-detected MIME mismatches. Do not silently broaden accepted formats during migration.

## Payment reminder worker

### Existing controls
- Requires a bearer secret and compares equal-length byte strings using a timing-safe comparison.
- Disables reminders when the feature cutoff is absent or invalid.
- Fails closed if WhatsApp credentials are missing.
- Claims work through `claim_payment_reminders`.
- Rechecks recipient eligibility immediately before sending via `payment_reminder_recipient`, including payment/receipt state as documented in the code.
- Writes the result only while the same request/token remains in `processing`.
- Does not automatically retry ambiguous network failures, explicitly to avoid duplicate WhatsApp messages.
- Returns a 503 if result persistence fails, so an operator can reconcile the outcome.

### Migration requirements
- Preserve authenticated scheduling, constant-time secret validation, the feature cutoff and no-store responses.
- Replace the claim RPC with an atomic D1 claim/lease transaction. A simple query of eligible requests followed by a separate update is unsafe under concurrent workers.
- Preserve the just-before-send recheck and ensure it is evaluated against current D1 payment/receipt state.
- Use a unique lease token and require it on completion. A stale worker must not overwrite a newer attempt.
- Keep the current conservative behavior for ambiguous sends until the WhatsApp provider's idempotency/reconciliation guarantees are verified.
- Record an attempt before or atomically with claim so a crash after external send but before result persistence can be detected and manually reconciled.
- Do not return phone numbers, reminder contents, credentials, or raw provider errors from the cron endpoint.

## Required tests before cutover

1. Missing secret, wrong secret and correct secret.
2. Invalid or absent enablement cutoff disables the worker.
3. Concurrent workers cannot claim the same reminder.
4. A payment/receipt arriving after claim but before send causes the reminder to be skipped.
5. A stale lease cannot finalize a newer attempt.
6. Send succeeds but persistence fails; no blind resend occurs.
7. WhatsApp credentials absent; no claim or send occurs.
8. The worker handles a provider timeout as an ambiguous result, not a confirmed failure safe for retry.
9. File detector rejects truncated or unsupported signatures and accepts the three supported signatures.
10. Client-declared MIME and size disagree with actual bytes; upload is rejected.

## Verification boundary

Static inspection only. The reminder SQL functions, scheduler configuration and live WhatsApp provider behavior were not executed or verified. No production changes were made.
