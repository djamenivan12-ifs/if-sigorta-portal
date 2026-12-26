# Production export checklist (read-only source discovery)

## Purpose

Prepare a controlled, auditable export from the existing Supabase project so the Cloudflare rebuild can be designed against the real source schema and real data counts. This document is a procedure, not evidence that an export has already been performed.

## Non-negotiable safety rules

- Do not delete, truncate, update, or otherwise mutate production Supabase data during discovery.
- Do not put database URLs, passwords, API keys, service-role keys, session tokens, passport/kimlik scans, payment proofs, or client personal data in GitHub.
- Store exports in a restricted local folder or encrypted private storage, not in the repository.
- Keep the current production website and Supabase backend unchanged while parity is incomplete.
- Treat exports as sensitive personal and financial data; limit access and define a retention/deletion date.
- Never migrate only a subset of rows silently. Record the scope and counts for every export.

## Export package to prepare

Create a timestamped package outside Git, for example `ifsigorta-source-export-YYYYMMDD-HHMM/`, with the following inventory. Do not commit this package.

| Artifact | Required content | Verification |
| --- | --- | --- |
| `schema/` | All application schemas, tables, columns, data types, defaults, primary/foreign keys, unique/check constraints, indexes, views, triggers, functions/RPCs and RLS policies | Compare against repository migrations and application callers |
| `data-manifest.csv` | One row per exported table: exact schema/table name, export format, row count, export timestamp, export method, checksum where feasible | Counts must be reproducible; explain intentionally excluded tables |
| `auth-manifest.csv` | Counts and supported metadata for users, identities, role/app metadata and auth-related tables; no passwords or tokens in the manifest | Decide whether password/session migration is supported; do not assume it is |
| `storage-manifest.csv` | Bucket, object key, size, content type, created/updated timestamps, checksum/ETag if available, and known database references | Reconcile objects and references without deleting unreferenced objects |
| `relationships.csv` | Foreign keys and application-level links that are not enforced by foreign keys | Confirm request/client/payment/policy/document/history links |
| `external-integrations.md` | Redacted inventory of email, WhatsApp, insurer/Skyline and IF AUTO integration settings and callback endpoints | No credentials; record where secrets are managed, not their values |
| `validation-report.md` | Table counts, null/duplicate checks for key identifiers, orphan-reference counts, object totals/bytes, known exceptions and reviewer | Must be signed off before any import is authorized |

## Recommended read-only discovery order

1. Record the source project identifier, region, timestamp, and the exact Git baseline used for comparison.
2. Export the complete database schema using a read-only database connection or the provider's schema-only export feature. Include all schemas used by the application, not just `public`.
3. Inventory tables and row counts. Prefer a consistent snapshot where supported; record that limitation if the export is not snapshot-consistent.
4. Export table data in a stable format (CSV or SQL) to restricted storage. Preserve identifiers, timestamps, nulls, enum values and JSON values exactly.
5. Export an object listing for every storage bucket, then calculate the full object count and total bytes. Keep object bytes in restricted storage; never commit them.
6. Export auth metadata only through supported provider mechanisms. Do not assume that password hashes, active sessions, MFA state or identity-provider credentials can be imported into a new auth system.
7. Reconcile the manifest with known dashboard/business totals and existing cleanup/archive rules.
8. Hash the export files and record checksums in the manifest. Keep a second protected copy before any migration rehearsal.
9. Run the Cloudflare import only against isolated preview D1/R2 resources, then compare source and destination counts and business invariants.
10. Repeat the export or use a documented delta/cutover strategy before production migration; a one-time export will become stale as the live site continues accepting requests.

## D1/R2 migration-specific checks

- D1 uses SQLite semantics, not PostgreSQL semantics. Review each function, trigger, RLS policy, exclusion constraint, advisory lock, JSON operator and concurrency assumption; redesign business invariants in Worker code and test them.
- Preserve original IDs and references where possible. Define a deterministic mapping only where unavoidable, and keep the mapping outside the public repository.
- Keep private documents private in R2. Require authorization on every read and use short-lived signed URLs or an equivalent controlled download mechanism.
- Confirm that document-retention rules, cancelled-request archives, refund proofs, payment history, accounting entries and audit logs are preserved.
- Do not infer that an object is safe to discard merely because a particular application query did not find a reference.
- Test restore/recovery from the exported data and object bytes before authorizing cutover.

## Go/no-go gate

A migration rehearsal is not approved until the export package is complete, sensitive data is secured, row/object counts reconcile, auth compatibility is decided, business invariants have regression tests, and the preview can be restored from the export. Production cutover additionally requires a tested write-freeze/delta plan, verified rollback, and explicit operator approval.

## Current state

**Not yet completed:** no complete production schema/data/auth export is represented by this checklist. No production data has been changed by adding this document.
