# Production payment guards and notification outbox audit — 2026-12-26

Read-only inspection of deployed routine and trigger definitions. No routines were executed and no production data changed.

## Refund and payment immutability

`guard_client_refund_history` prevents deleting refund history except during the guarded deletion path for a request already represented by a cancelled-request archive. Updates may only perform the first documented void: all fields other than `voided_at`, `voided_by`, and `void_reason` must remain unchanged; an already-voided refund cannot be changed again.

`guard_refunded_payment` prevents changing a payment's request, expected amount, status, or verification timestamp while it has any non-voided refund.

**D1 requirement:** model refund voiding as an append-preserving, one-time transition. Protect the linked payment fields while active refunds exist. Keep the exception for archive finalization only if the replacement archive process proves the archive and all related files/records first.

## Notification outbox claims and retry

`claim_notifications(p_limit)` claims pending/failed due events with fewer than five attempts, in creation order, capped at three per call. It changes status to processing, generates a lease token/time and increments attempts using row locks/skip-locked.

`finish_notification` updates an event only when its ID and lease token match and it remains processing. It sets sent/failed, clears the lease, and uses a retry delay of five minutes multiplied by attempt count only when retry is explicitly requested. A successful provider acceptance creates an activity log for policy-availability notifications.

`finish_notification_result` requires a provider message ID on success, rejects inconsistent provider IDs, and records provider acceptance/failure metadata. Delivery callbacks are handled by `record_notification_delivery`, which validates statuses and IDs and preserves stronger delivery evidence against stale/conflicting callbacks (for example, read beats delivered, and delivered/read can supersede some failure statuses). It records policy WhatsApp delivery events in the activity log.

`retry_notification` is admin-only and requires a reason. It resets a failed event or a processing event whose lease is older than ten minutes, clears delivery metadata and attempts, and returns it to pending.

**D1/R2/Worker requirement:** preserve leases and compare-and-swap on the exact lease token; do not let a stale worker finalize a newer claim. Use bounded attempts and backoff, preserve provider message IDs, process callbacks idempotently, and distinguish provider acceptance from delivered/read. Manual retry must require an admin session and an audit reason.

## Manual policy WhatsApp notification

`claim_policy_notification` verifies admin/agent role and agent assignment, requires the request to be policy_available and every required policy PDF to exist, and requires a stable operation ID. Replaying the same operation by the same actor returns the prior event rather than creating a second send. It rate-limits recent/in-flight attempts, adopts a pending automatic event where possible, otherwise creates a processing event with a lease, and records a workflow operation plus activity log. It derives recipient contact from the partner for partner-source requests and from the client snapshot/current client for direct requests.

**Migration requirement:** preserve required policy availability checks, actor/assignment scope, operation idempotency, in-flight and cooldown protections, automatic-event adoption, and audit records. Validate R2 object existence and ownership before claiming.

## Operational cautions

- Notification delivery and reminders must be scheduled deliberately; the audited payment reminder cron is inactive. Do not turn it on implicitly.
- `claim_notifications` is not itself a provider call; the Worker must claim, send, then finish using the lease token.
- Keep outbox state transitions, attempts, provider identifiers, delivery evidence, workflow operation and activity logging consistent across retries.
- Test stale leases, duplicate claims, send timeout after provider acceptance, duplicate webhooks, out-of-order webhooks, manual retry and two-year policy completeness.

No production writes, Cloudflare deployment, DNS changes, or data migration were performed.
