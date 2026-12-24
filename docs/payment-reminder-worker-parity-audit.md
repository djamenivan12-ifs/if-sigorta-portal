# Payment reminder worker: runtime and retry parity audit

**Scope:** static review of `app/api/cron/payment-reminders/route.ts` on `develop`, alongside the reminder-claim SQL reviewed in `payment-refunds-reminders-rpc-parity-audit.md`. No request was sent to the live endpoint and no reminder was delivered.

## Runtime contract

- Endpoint accepts POST only by framework routing and requires an exact `Authorization: Bearer <PAYMENT_REMINDER_CRON_SECRET>` value, compared with `timingSafeEqual` after checking byte lengths.
- If `PAYMENT_REMINDERS_ENABLED_FROM` is missing or not parseable, it returns `{ enabled: false }` without claiming work.
- Missing WhatsApp access token or phone-number ID returns 503 before claims are made.
- The worker claims reminders through `claim_payment_reminders(p_since)`, then rechecks each recipient through `payment_reminder_recipient` immediately before calling the WhatsApp sender.
- It records `sent`, `skipped` or `failed` plus provider message ID and finish timestamp, conditional on the same request ID, claim token and `processing` state.
- If the finish update fails or no row matches, it returns 503 with a message requiring verification.
- The source explicitly avoids automatic retry after ambiguous network failure to reduce duplicate external messages.

## Migration implications

1. **Keep the endpoint disabled until configuration and the new provider path are verified.** A database migration alone must not enable outgoing WhatsApp reminders.
2. Preserve constant-time secret comparison, no-store response headers, enable-from cut-off and preflight checks. Ensure the cron secret is never logged or returned.
3. Preserve the final eligibility recheck before sending. A claim is not sufficient because a payment or receipt can arrive after claim time.
4. Keep claim tokens and conditional completion updates. A stale worker must not overwrite a newer claim.
5. There is an unavoidable distributed-systems edge case: WhatsApp may accept a message while the HTTP response is lost. The current implementation deliberately does not auto-retry ambiguous failures; D1/R2 migration must not change this to automatic resend without a provider-supported idempotency mechanism.
6. The claim SQL limits each batch to three. The worker itself processes returned rows sequentially and has a 60-second maximum duration; keep batches bounded and measure real provider latency before changing that limit.
7. The handler uses a Supabase service-role client for both RPC calls and the reminder-table update. In a D1 implementation, use a server-only binding and enforce the same authorization at the endpoint and database-operation boundary.
8. Preserve counts for sent/skipped/failed and a clear operational path for ambiguous failures. Do not expose recipient phone numbers or message payloads in errors.

## Tests required before enabling the migrated worker

- No secret / wrong secret / same-length wrong secret.
- Feature cutoff absent, invalid and valid.
- WhatsApp credentials absent.
- Recipient becomes ineligible after claim but before send.
- Duplicate cron invocations cannot claim the same request concurrently.
- Claim token changes while an older worker is running.
- Provider rejection versus network timeout after provider acceptance.
- Completion-write failure after successful send.
- Batch boundary at three claims and retry of expired processing leases.

## Status

Source inspection only. No runtime, WhatsApp delivery, D1 implementation, or Cloudflare deployment was tested. The worker is not approved for cutover by this document.
