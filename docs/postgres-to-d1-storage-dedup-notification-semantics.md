# PostgreSQL-specific migration semantics: storage retention, deduplication and notification delivery

**Scope:** static review of these production-branch migration files on `develop`:
- `supabase/migrations/202609170008_storage_retention.sql`
- `supabase/migrations/202609170009_admin_requests_pagination.sql`
- `supabase/migrations/20261207130238_prevent_duplicate_insurance_requests.sql`
- `supabase/migrations/20261207134708_expand_admin_partner_search.sql`
- `supabase/migrations/20261209144423_notification_delivery_tracking.sql`
- `supabase/migrations/20261209162550_manual_policy_notification.sql`

This is a static SQL-to-D1 parity review. No SQL was applied to production and no tests were run in this step.

## 1. Document retention and safe adoption

The retention migration defines a `document_preparations` state machine: `prepared`, `adopted`, `deleting`, `deleted`. It binds prepared paths to a request ID, blocks adoption for a different request, and installs triggers on both `uploaded_documents` and `insurance_policies`. The cleanup claim expires paths in batches of at most 20, skips paths still referenced by either table, and permits reclaiming a `deleting` lease only after ten minutes. Cleanup completion only marks matching rows still in `deleting` as `deleted`.

**D1/R2 parity requirements**
- Preserve a durable state machine and conditional state transitions, not a single expiry timestamp.
- Before R2 deletion, re-check that the exact object key has no live document/policy references and that the cleanup lease is still current.
- Make object deletion idempotent and tolerate crashes between R2 deletion and the D1 state update. Repeated deletion of a missing object should be handled as a safe terminal outcome only after authorization and reference checks.
- Do not treat expired rows as proof that the object is disposable. Existing rows without preparation records are deliberately outside this cleanup worker.
- Keep object-key validation strict and request-bound. Canonicalize or reject path separators and traversal patterns consistently; never allow a user-controlled key to select an arbitrary bucket/key.

## 2. Duplicate request detection

The duplicate-prevention migration normalizes passport numbers by removing whitespace and uppercasing; Kimlik values are normalized to digits only. The period key uses Kimlik expiration when `has_kimlik` is true, otherwise insurance start date; duration must also match. Cancelled requests are excluded.

The lookup obtains transaction-scoped advisory locks for the normalized identity keys in stable sorted order, then selects the earliest matching non-cancelled request. Direct submissions return tracking details only if the stored and submitted WhatsApp numbers match; otherwise the response indicates tracking is required without revealing dossier details. Partner submissions validate active partner identity and submission UUID, preserve replay handling, and reject duplicates owned by another source/partner with a generic message.

**D1 parity requirements**
- Replace PostgreSQL advisory locks with a documented atomic serialization strategy, backed by a unique/lock table or transactionally guarded claim operation. A check-then-insert without concurrency control can reintroduce duplicates.
- Use exactly the same normalization rules in every submission path and in any uniqueness/lookup mechanism.
- Preserve the different direct-vs-partner disclosure rules and same-submission replay/payload-validation behavior.
- Test simultaneous submissions with passport-only, Kimlik-only, both identifiers, cancelled prior requests, differing periods, and differing durations.

## 3. Search, pagination and Istanbul date boundaries

The admin request pagination RPC derives the actor role from `auth.users.raw_app_meta_data.role`, limits agents to their assigned requests plus unassigned requests, and lets admins inspect all requests. It returns a stable page order using `created_at DESC, id`, with 20 rows per page. Date filters use `Europe/Istanbul` boundaries, and the later migration expands search to partner company name/code and normalized nationality.

The normalization function depends on PostgreSQL's `unaccent` extension. Search behavior also uses PostgreSQL-specific functions such as `regexp_replace`, `unnest`, JSON operators and `strpos`.

**D1 parity requirements**
- Port search normalization explicitly and test Turkish letters, diacritics, casing, spaces and punctuation against the current behavior.
- Keep actor-role and assignment scope enforced in the trusted server/database boundary, not merely in the client.
- Preserve stable pagination and Istanbul local-day inclusive/exclusive bounds; test DST/history and midnight boundaries where applicable.
- Treat unsupported filters and empty search mode consistently; do not broaden agent visibility to make queries easier.

## 4. Notification delivery state and manual send idempotency

The delivery-tracking migration adds a unique partial index for non-null provider message IDs and records delivery state/time/error. Callback handling rejects malformed provider IDs/statuses, matches the provider ID or a narrow in-flight policy-notification lease, and prevents weaker or older callbacks from overwriting stronger delivery evidence (for example, delivered/read). Retry is admin-only and requires a reason.

The manual policy notification RPC:
- derives actor role from auth metadata and restricts agents to assigned requests;
- requires `policy_available` and all required annual policy files to exist;
- uses a caller operation UUID and `workflow_operations` for replay protection;
- locks the request row and applies a cooldown to avoid rapid repeat sends;
- validates the normalized destination phone;
- adopts an existing pending outbox event instead of creating a second send;
- records the operation and activity log in the same database transaction.

**D1 parity requirements**
- Use an atomic operation ledger and compare replay payload/actor before returning the original result.
- Preserve lease tokens/generations so stale workers cannot finalize a newer attempt.
- Enforce uniqueness for provider message IDs and make webhook updates monotonic under concurrency.
- Keep manual notification throttling and authorization checks inside an atomic server-side operation.
- Do not automatically retry ambiguous external-send outcomes without reconciliation; the provider may already have accepted the message.

## 5. PostgreSQL features that cannot be copied verbatim

The reviewed migrations use PostgreSQL-specific constructs: PL/pgSQL functions, `SECURITY INVOKER`, row-level security and grants, triggers, `FOR UPDATE` / `SKIP LOCKED`, advisory transaction locks, partial indexes, `jsonb`, `unaccent`, and PostgreSQL error codes. D1 is SQLite-based and does not provide drop-in equivalents for these constructs.

For each RPC/trigger, define the replacement transaction boundary, authorization source, error mapping, uniqueness guarantees and concurrent-worker behavior explicitly. A mechanical syntax translation is not sufficient.

## Verification boundary

- Files were inspected from `develop`; this is source-level evidence only.
- No live database calls, migration execution, test run, deployment, R2 operation, or production mutation occurred in this step.
- A migration-specific parity suite is still required to exercise concurrent duplicate submissions, cleanup lease races, notification callback ordering, operation replay, Istanbul date filtering, and role/assignment restrictions against the actual D1 implementation.
