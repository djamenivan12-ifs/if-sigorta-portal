# Audit initial — migration Cloudflare D1 / R2

Date: 2026-12-24  
Base inspected: `develop` at `4749d6167250fa1f7e48794e11a9f8bee661ea55`  
Working branch: `migration/cloudflare-d1-audit`  
Status: documentation only; no production, database, storage, DNS, or deployment changes.

## Goal and constraints

- Restore service as quickly and safely as possible.
- Keep additional recurring cost at or below approximately USD 5/month.
- Prepare a Cloudflare architecture using Workers + D1 for relational data and R2 for private documents.
- Preserve existing production data, authorization boundaries, auditability, payment/insurance workflows, and private document access.
- Do not cut over production or delete source objects without explicit approval and a verified rollback plan.

## Findings confirmed from repository inspection

1. The app is a Next.js 16 application and directly depends on `@supabase/ssr` and `@supabase/supabase-js`.
2. Authentication relies on Supabase Auth, server-side cookie sessions, `auth.getUser()`, and `user.app_metadata.role`. Partner authorization also looks up partner records in the database.
3. Privileged server operations use a Supabase service-role client. A migration must replace this with server-only Cloudflare bindings and explicit application authorization; a D1 database binding is not a drop-in replacement for the Supabase service client.
4. Document operations are spread across multiple API routes and helpers, not a single storage module. Observed operations include signed uploads, signed downloads, object verification, object copy, deletion, archive downloads, policy PDFs, payment receipts, and refund proofs.
5. `verifyStoredDocument` currently verifies an object by listing Supabase Storage metadata, downloading the object, checking its size (maximum 10 MiB), and inspecting its file signature. R2 support must retain equivalent validation and size/type limits.
6. Payment and dossier workflows use Postgres RPCs and transactions. Migrations include PL/pgSQL, JSONB, row/advisory locks, auth schema references, `btree_gist` exclusion constraints, and `pg_cron`. These are not directly portable to D1/SQLite and need deliberate redesign and regression tests.
7. Cancelled-dossier archiving uses dedicated tables, single-use tokens, hashes, and a scheduled worker. This behavior must be preserved or explicitly replaced before the old workflow is disabled.
8. The existing `feature/storage-optimization` branch is **diverged** from `develop` (10 commits ahead, 2 behind at audit time). It contains storage experiments and test workers, including a deliberately locked documents worker. It must not be merged wholesale into the migration branch without reconciling the divergence and reviewing every change.
9. `.env.example` documents Supabase, Resend, WhatsApp, site URL, and payment-reminder settings. A Cloudflare deployment will need a secret/binding inventory and a clear separation between preview and production credentials.
10. No production write, object deletion, DNS change, migration, deployment, or paid-plan change has been performed as part of this audit.

## Key architectural blockers

### Authentication
- Supabase Auth sessions and `app_metadata.role` cannot simply be preserved by switching the database binding.
- Decide and implement a replacement identity/session system, including password/session migration or a controlled password reset plan, role claims, partner scoping, logout, session expiry, CSRF protections, and account recovery.
- Never store passwords in plaintext or expose service secrets to browser code.

### Database
- D1 uses SQLite semantics; existing Postgres migrations and RPCs cannot be applied unchanged.
- Inventory every table, foreign key, unique constraint, trigger, RLS policy, RPC, scheduled job, and query before writing a migration.
- Translate critical operations to transactional D1 statements or server-side Worker services, with idempotency and concurrency protections.
- Keep an export, row-count reconciliation, and business-invariant checks before any cutover.

### Private documents
- R2 is object storage, not a replacement for Supabase Storage signed URL APIs.
- Implement private-by-default access through server routes or short-lived, narrowly scoped grants; never make passport, identity, payment, or policy documents public.
- Preserve content signature validation, size limits, safe path generation, hash verification, and ownership/authorization checks.
- Use a manifest with source key, destination key, size, SHA-256, owner/reference, and verification result. Keep originals until every referenced object has been verified and rollback has been rehearsed.
- Review KVKK, data residency, and cross-border transfer implications before moving personal/insurance documents to a different provider/region.

### Runtime and integrations
- Inventory all Next.js routes and server actions that use Supabase, including email, WhatsApp, reminders, accounting, policy download, partner portal, and admin.
- Confirm compatibility of the existing Next.js deployment target with Cloudflare. A Cloudflare Workers deployment may require adapter/configuration changes; do not assume Vercel configuration is reusable.
- Rebuild scheduled jobs explicitly using Cloudflare Cron Triggers or another approved scheduler, with idempotency and observability.

## Recommended implementation sequence

1. Finish a read-only inventory of tables, constraints, RLS, RPCs, triggers, scheduled jobs, and every Supabase call site.
2. Establish a clean Cloudflare migration branch based on current `develop`; do not merge the diverged storage experiment branch wholesale.
3. Build a minimal preview Worker/D1 schema and an authentication proof of concept first. Validate the admin, agent, partner, and client roles before migrating real records.
4. Implement a storage adapter for R2 behind existing server routes, with tests for authorization, signatures, size limits, path traversal, and signed access.
5. Translate one business workflow at a time, starting with low-risk read-only paths, then submission/payment/policy workflows and accounting/archives.
6. Create a repeatable export/import process and reconciliation report. Test against synthetic data first, then staging data if available and explicitly authorized.
7. Run build, lint, typecheck, existing regression tests, and new Cloudflare-specific tests. Test backup/restore and rollback.
8. Only after all gates pass, request approval for production cutover. Keep Supabase source data and objects intact through a defined observation window.

## Immediate next audit targets

- Enumerate all Supabase imports and calls across `app/`, `lib/`, `components/`, and `supabase/`.
- Read all SQL migrations to build a dependency map of tables, functions, triggers, RLS, and cron jobs.
- Inspect the deployed Vercel commit and deployment health separately; GitHub's current `develop` head is not proof of what is live.
- Inspect the exact production restriction state and determine the least risky restoration option. Do not delete production files as a quota workaround without fresh reference checks and authorization.

## Acceptance gates before production cutover

- All critical table counts and business invariants reconcile.
- Role isolation and partner/client scoping pass automated tests.
- Upload, download, policy, receipt, refund proof, and archive workflows pass end-to-end tests.
- Payment operations are idempotent and concurrent requests cannot double-process.
- Email/WhatsApp notifications and scheduled reminders are verified.
- R2 objects are private; every migrated object has matching size and SHA-256.
- Rollback steps are rehearsed and source data remains recoverable.
- User explicitly approves the production cutover and any irreversible action.
