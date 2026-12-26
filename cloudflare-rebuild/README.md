# IF Sigorta — Cloudflare-first rebuild

## Goal
Remove Supabase as a runtime dependency and rebuild on Cloudflare while preserving business history and site statistics. This branch is isolated from production; do not merge or switch DNS until the replacement passes the cutover checklist.

## Target architecture
- Next.js frontend remains on Vercel initially to minimize downtime; it talks only to Cloudflare Workers for backend APIs.
- Cloudflare Workers: authenticated API, authorization checks, business rules, rate limits, notifications and signed document URLs.
- D1: structured business data and durable audit/statistics records.
- R2 private buckets: customer documents, payment proofs, policy copies and cancelled-request archives.
- Authentication: a dedicated auth implementation backed by D1 (password hashes using a reviewed password-hashing library, secure HttpOnly cookies, rotation/revocation, MFA-ready admin accounts). Do not migrate raw passwords or store plaintext credentials. Existing users may need a secure password-reset flow unless a safe password-hash migration is verified.
- Cloudflare Turnstile may be added to public forms after basic flow is stable.

## Non-negotiable invariants
1. Never wipe production Supabase or change production DNS during the rebuild.
2. Preserve requests, clients, policies, renewals, payments, refunds, commissions, price grids, partner/agent/admin roles, notification templates, audit logs and statistics.
3. R2 objects are private by default; downloads require authorization and short-lived signed URLs.
4. Never trust role or account IDs supplied by the browser; authorize on the server for every operation.
5. Use idempotency keys for payment decisions, policy issuance callbacks and import batches.
6. Maintain a reconciliation report: row counts per entity, financial totals, object counts/bytes, and dashboard-statistics parity.
7. Keep the existing Skyline automation isolated behind a server-side adapter; no provider credentials in browser code.
8. No secrets in source control. All production credentials are configured in Cloudflare/Vercel secret stores.

## Delivery phases
### Phase 0 — Baseline
- Record current production deployment SHA and preserve it as rollback.
- Inventory all Supabase calls, tables, RPCs, triggers, RLS policies, storage buckets and auth flows.
- Export schema/data and verify backup integrity before any data migration.
- Define baseline dashboard figures and financial totals.

### Phase 1 — Cloudflare foundation
- Create D1 database and versioned migrations.
- Create private R2 buckets and Workers bindings.
- Add health/readiness endpoints and structured redacted logs.
- Add a repository-level test harness using local D1/R2 emulation where feasible.

### Phase 2 — Data model and API
- Port entities and business rules in small, reviewed migrations.
- Implement API routes with schema validation, server-side authorization, rate limits and audit logging.
- Port the statistics queries and compare against baseline values.

### Phase 3 — Documents
- Import only files required by active dossiers, financial/audit retention, and legally/business-required history.
- Verify SHA-256 hashes and object counts before marking any batch complete.
- Do not rely on Skyline policy PDFs as a replacement for customer uploads or payment evidence.

### Phase 4 — Authentication
- Implement login/logout/session rotation, role mapping, password reset and account recovery.
- Verify admin, agent, partner and client permissions using test accounts.
- If existing password hashes cannot be safely imported, require reset; never weaken authentication to speed cutover.

### Phase 5 — Parallel validation and cutover
- Run old and new read paths in comparison mode without duplicate writes.
- Validate new request submission, tracking, admin workflow, partner pricing, payments/refunds, document upload/download, notifications and dashboard totals.
- Switch traffic only after all critical checks pass. Keep the old deployment and export as rollback; do not delete Supabase until the user explicitly approves final decommissioning after validation.

## Cutover checklist
- [ ] D1 schema migrations apply from empty database
- [ ] R2 private access and signed downloads tested
- [ ] All required data imported and reconciled
- [ ] Historical statistics match baseline
- [ ] Authentication and authorization tests pass for every role
- [ ] Payment/refund/accounting totals reconcile
- [ ] Documents pass checksum verification
- [ ] Skyline automation smoke tests pass without real policy issuance
- [ ] Public form and client tracking tested
- [ ] Production rollback plan rehearsed
- [ ] User approves cutover and later Supabase decommission

## Current known incident
Production Vercel logs reported Supabase `exceed_storage_size_quota` restrictions affecting auth middleware, `/api/contact-settings`, and `/api/tracking` during 2026-12-23 to 2026-12-26. The replacement must not depend on Supabase to serve these routes. This rebuild does not itself restore the current production service; emergency recovery and replacement cutover are separate tracks.
