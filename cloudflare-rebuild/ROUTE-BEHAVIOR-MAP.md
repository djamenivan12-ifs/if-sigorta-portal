# Source route behavior map (first-pass)

Source reviewed: `develop` branch. This is a migration-parity aid, not an implementation or proof of production behavior. Keep all source-specific validation, authorization, side effects, and failure semantics when porting to Cloudflare.

## 1. `POST /api/requests` — public dossier creation

- **Access:** public endpoint; rate limit by client IP, 8 requests per 10 minutes.
- **Input:** JSON with `payload`, `uploadSessionId`, and uploaded-document metadata. Files are uploaded separately to private Supabase Storage before this call.
- **Documents:** passport required; when `hasKimlik` is true, both Kimlik sides are required. Accepts PDF/JPEG/PNG, maximum 10 MiB each. The storage path must be under `pending/{uploadSessionId}/{documentType}/`; actual stored MIME type and size are verified.
- **Validation/business rules:** normalizes names and passport number; language falls back to French; validates required identity/contact/address fields, gender, duration (1 or 2 years), birth date, Kimlik number/expiry or future insurance start date. Price is recalculated server-side; browser-supplied price is not trusted.
- **Persistence:** copies documents into request-specific paths, then calls the `create_direct_request` database RPC with client, request, and document data. RPC result can indicate a reused dossier to avoid duplicate creation; request code collision returns 409. A created request starts at `waiting_payment`.
- **Side effects to inventory:** activity logging, renewal-related follow-up logic, storage copies and any downstream notifications are in the full handler and must be traced before porting.
- **Parity tests required:** rate limiting; malformed JSON/fields; upload-session/path/type/size checks; passport/Kimlik requirements; price recomputation; identity/client reuse; concurrent duplicate submission; uncertain RPC response; storage copy failure; exact status and response shape.

## 2. `POST /api/tracking` — public dossier tracking

- **Access:** public endpoint; rate limits are declared as 30 requests/IP and 10 identity attempts per 10-minute window.
- **Input:** request code, WhatsApp country code, and WhatsApp number. Request code is trimmed and uppercased; phone number is normalized to digits.
- **Security/privacy:** the tracking result must remain gated by matching dossier code and phone identity; preserve both rate limits and `Cache-Control: no-store`.
- **Response data:** handler contains policy-year fields for policy number, year, issue/expiry dates, storage path and upload timestamp. Review the remaining handler before implementing exact response fields and all failure codes.
- **Parity tests required:** normalized inputs, invalid/missing identity, per-IP and per-identity limits, no data leakage on mismatch, private policy-document access and no-store behavior.

## 3. `POST/PATCH /api/admin/requests/[id]/status` — status/payment workflow

- **Authentication:** obtains the current user through the server Supabase session; unauthenticated requests return 401. Role is read from `user.app_metadata.role`; mutations also use a request-scope helper. Verify the complete role/action matrix in the source before porting.
- **Allowed actions:** `confirm_payment`, `reject_payment`, `start_policy`, `cancel_request`.
- **Payment decisions:** rejection requires a reason. Payment handling uses `decidePayment`; preserve payment id/operation idempotency and conflict responses.
- **Start policy:** selects an insurer and active cost rate for age/duration/effective date, snapshots the actual cost, and conditionally transitions only a `payment_confirmed` dossier to `policy_preparation`. The cost is server-derived, not client-supplied.
- **Cancellation:** a dossier with `policy_available` cannot be cancelled through this action; already-cancelled requests return conflict. The update is conditional on the previously-read status to prevent stale overwrites.
- **Audit:** activity logging is best-effort and must not undo a completed business operation.
- **Parity tests required:** roles and partner scope; invalid actions; rejected-payment reason; duplicate payment decisions; active-rate selection; stale status race; cancellation guard; activity log failure.

## 4. `POST/PATCH /api/admin/accounting/refunds` — refunds

- **Access:** administrator only via `requireApiRole(["admin"])`.
- **POST input:** multipart form with payment ID, operation ID, positive amount (up to two decimals), valid date, method (`bank_transfer`, `cash`, `card`, `other`), reason and reference. Optional proof limited to 4 MiB; file signature must identify PDF/JPEG/PNG.
- **Proof storage:** private `refund-proofs` bucket; deterministic path from actor, operation ID and SHA-256 bytes. Duplicate upload is tolerated for safe retries.
- **Database operations:** `record_client_refund` records the refund; `void_client_refund` reverses a recorded refund with a reason. Database error codes map to specific 403/404/409/503-style responses.
- **Safety:** do not delete proof files when the RPC result is uncertain; the transaction may have committed. Successful writes revalidate the admin accounting layout.
- **Parity tests required:** admin-only access; all validation boundaries; proof MIME spoofing; duplicate operation; over-refund and unconfirmed-payment constraints enforced by database; voiding audit trail; uncertain RPC outcome.

## 5. `POST /api/cron/payment-reminders` — WhatsApp payment reminders

- **Access:** POST only; requires `Authorization: Bearer ...` matched in constant time against `PAYMENT_REMINDER_CRON_SECRET`. Missing/invalid secret returns 401.
- **Feature gate:** if `PAYMENT_REMINDERS_ENABLED_FROM` is absent/invalid, returns `{ enabled: false }`. Missing WhatsApp credentials returns 503.
- **Claim and send:** calls `claim_payment_reminders` with the configured start timestamp, then calls `payment_reminder_recipient` immediately before sending. Sends through WhatsApp and records sent/skipped/failed state using a claim token.
- **Retry safety:** ambiguous network failures are not automatically retried, avoiding duplicate messages. If completion state cannot be recorded, returns 503 for manual verification.
- **Parity tests required:** secret comparison; feature flag; credential absence; concurrent claims; recipient recheck; send ambiguity; token-guarded completion; counts and response semantics.

## Cross-cutting migration requirements

1. Do not replace PostgreSQL RPCs with multiple uncoordinated D1 statements where atomicity/idempotency matters.
2. Preserve role checks and row-level partner scope in the API layer; never expose service credentials to the browser.
3. Keep uploaded objects private and implement signed/authorized download routes before moving any object to R2.
4. Match status codes, response bodies, no-store headers, rate limits and retry behavior.
5. Treat this as a partial map. Inspect remaining code and SQL function definitions before declaring route parity complete.
