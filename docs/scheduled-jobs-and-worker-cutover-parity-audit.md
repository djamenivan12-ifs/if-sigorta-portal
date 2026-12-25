# Scheduled jobs and worker cutover parity audit

**Source baseline:** `develop` at `4749d6167250fa1f7e48794e11a9f8bee661ea55`  
**Audit branch:** `migration/cloudflare-d1-audit`  
**Method:** cross-check of the previously recorded read-only `cron.job` metadata with reviewed route/SQL behavior. This document does not change any schedule and does not prove the endpoint or worker is currently healthy.

## 1. Scheduled-job inventory from the recorded production snapshot

| Job | Recorded schedule | Recorded state | Responsibility / migration note |
|---|---|---|---|
| `if-sigorta-payment-reminders` | Every minute | **Inactive** | Calls `/api/cron/payment-reminders`; the presence of route code does not mean reminders are being scheduled in production |
| `if-sigorta-weekly-cancelled-archives` | Monday 00:00 | Active | Queues cancelled dossiers for archival; preserve Istanbul-vs-UTC interpretation and ensure weekly work is idempotent |
| `if-sigorta-cancelled-archive-worker` | Every 10 minutes | Active | Dispatches archive processing; preserve claim limits, leases, integrity checks and retry safety |
| `if-sigorta-completed-document-copy-cleanup` | Every 5 minutes | Active | Cleans completed temporary document copies; preserve reference checks and the exact eligibility cutoff |

These states are from the audit snapshot, not a fresh live query in this step. Do not enable, disable, or reschedule any production job based solely on this document.

## 2. Important operational consequence

The payment-reminder scheduler is recorded as inactive while its application route and SQL claim function exist. This creates a configuration-versus-code discrepancy that should be resolved deliberately:

1. Confirm with a fresh read-only production metadata check whether the job is still inactive.
2. Inspect operational logs/metrics to establish whether reminders are actually being sent by another scheduler or manual process.
3. Obtain an explicit business decision about whether automated reminders should be active.
4. If approved, test the Cloudflare replacement in a non-production environment first, with a disable switch and alerting.
5. Do not enable the current Supabase job as a side effect of this audit or run both schedulers simultaneously.

## 3. Required parity contract for Cloudflare Workers / scheduled triggers

### Scheduling and time
- Record the intended business timezone for each schedule; do not assume a cron expression is automatically interpreted in `Europe/Istanbul`.
- Define whether a missed schedule is skipped or caught up after an outage.
- Keep weekly archive selection based on the business's documented date semantics, not the worker's host timezone.
- Test daylight/time-boundary behavior even though Türkiye currently uses UTC+03:00 year-round; use explicit timezone conversions for Istanbul-local dates.

### Claiming and concurrency
- A scheduled invocation is only a trigger, not a guarantee of single execution.
- Use an atomic claim with a unique token/lease generation and bounded batch size.
- Every completion update must match the current lease token and expected state.
- A stale worker must not overwrite a newer claim's result.
- Ensure overlapping invocations cannot archive, clean up, or send the same item twice.

### Retry and ambiguous outcomes
- Distinguish safe retries from an external provider accepting a message/upload while the local completion write fails.
- Use provider idempotency keys where supported and store the external operation ID.
- Do not automatically resend an ambiguous WhatsApp/email notification merely because the worker timed out.
- For R2 archive writes, verify object bytes/hash and make finalization idempotent; do not assume a successful upload means D1 metadata was finalized.
- Emit structured counts for claimed, succeeded, skipped, retried, ambiguous, and failed items without logging personal document contents or secrets.

### Disable, alerting and ownership
- Each worker needs a documented disable mechanism and a named operational owner.
- Alert on repeated failures, stale leases, unexpected zero throughput, and growing queue age.
- Avoid silent success when no items were eligible; distinguish “nothing to do” from “query/authorization failed.”
- Keep credentials in managed secrets, never cron command text, source files or logs.

## 4. Pre-cutover checklist

- [ ] Refresh the live scheduler inventory read-only and compare it with this snapshot.
- [ ] Capture each job's exact command/function, owner, schedule timezone and last-run/success metadata where available.
- [ ] Map every job to the exact replacement Worker and its D1/R2 operations.
- [ ] Decide reminder activation separately; verify no duplicate scheduler will run.
- [ ] Test two overlapping invocations, worker crash after claim, lease expiry, and stale completion.
- [ ] Test provider timeout after acceptance and reconcile ambiguous sends without blind resend.
- [ ] Test archive/cleanup failure between object operation and database finalization.
- [ ] Define alert thresholds, log retention, secret handling and an emergency disable procedure.
- [ ] Run a non-production rehearsal and document exit codes/results and rollback.
- [ ] Obtain explicit approval before production scheduler changes.

## 5. Limits and safety

This is a source-and-snapshot audit, not a live health check. No fresh production query, message send, storage deletion, scheduler change, deployment, or D1/R2 provisioning was performed. A recorded schedule is not proof of successful execution. Production scheduling remains unchanged.
