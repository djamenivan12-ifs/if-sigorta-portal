# Source API and migration inventory

Generated from the `develop` Git tree on 2026-12-26. This is a path inventory only: it does not inspect route implementation, prove behavior, or indicate Cloudflare migration completion.

## Scope snapshot

- API route files found: 62
- Supabase migration files found: 29
- Source branch: `develop`
- Cloudflare rebuild branch: `rebuild/cloudflare-first`
- Production safety: source-only inspection; no production database or storage changes.

## API route paths

### Public / customer
- `app/api/bank-settings/route.ts`
- `app/api/contact-settings/route.ts`
- `app/api/insurance/price/route.ts`
- `app/api/requests/route.ts`
- `app/api/requests/upload-url/route.ts`
- `app/api/requests/[id]/cancel/route.ts`
- `app/api/requests/[id]/payment/route.ts`
- `app/api/requests/[id]/payment-upload-url/route.ts`
- `app/api/tracking/route.ts`
- `app/api/tracking/payment-receipt/route.ts`
- `app/api/tracking/payment-receipt-upload-url/route.ts`
- `app/api/tracking/policy/route.ts`
- `app/api/turkey/route.ts`

### Partner
- `app/api/partner/me/route.ts`
- `app/api/partner/draft/route.ts`
- `app/api/partner/insurance/price/route.ts`
- `app/api/partner/requests/route.ts`
- `app/api/partner/requests/upload-url/route.ts`
- `app/api/partner/requests/[id]/payment/route.ts`
- `app/api/partner/requests/[id]/payment-upload-url/route.ts`
- `app/api/partner/requests/[id]/policy/route.ts`
- `app/api/partner/requests/[id]/documents/[documentId]/route.ts`

### Admin — requests, clients, partners, agents
- `app/api/admin/requests/[id]/assign/route.ts`
- `app/api/admin/requests/[id]/claim/route.ts`
- `app/api/admin/requests/[id]/documents/[documentId]/route.ts`
- `app/api/admin/requests/[id]/insurance-options/route.ts`
- `app/api/admin/requests/[id]/notes/route.ts`
- `app/api/admin/requests/[id]/policies/[policyId]/route.ts`
- `app/api/admin/requests/[id]/policy-upload-url/route.ts`
- `app/api/admin/requests/[id]/policy/route.ts`
- `app/api/admin/requests/[id]/status/route.ts`
- `app/api/admin/requests/[id]/whatsapp/route.ts`
- `app/api/admin/clients/[id]/notes/route.ts`
- `app/api/admin/clients/[id]/notes/[noteId]/route.ts`
- `app/api/admin/partners/route.ts`
- `app/api/admin/partners/[id]/route.ts`
- `app/api/admin/partners/prices/route.ts`
- `app/api/admin/partners/[id]/prices/route.ts`
- `app/api/admin/agents/route.ts`
- `app/api/admin/agents/[id]/route.ts`
- `app/api/admin/archives/[id]/route.ts`
- `app/api/admin/exports/dossiers/route.ts`
- `app/api/admin/maintenance/route.ts`
- `app/api/admin/search/route.ts`

### Admin — accounting and settings
- `app/api/admin/accounting/insurance-companies/route.ts`
- `app/api/admin/accounting/insurance-companies/[id]/route.ts`
- `app/api/admin/accounting/insurance-deposits/route.ts`
- `app/api/admin/accounting/insurance-rates/route.ts`
- `app/api/admin/accounting/insurance-rates/[id]/route.ts`
- `app/api/admin/accounting/insurance-withdrawals/route.ts`
- `app/api/admin/accounting/nationality-grids/route.ts`
- `app/api/admin/accounting/refunds/route.ts`
- `app/api/admin/accounting/refunds/[id]/proof/route.ts`
- `app/api/admin/reports/monthly/route.ts`
- `app/api/admin/renewals/[id]/contact/route.ts`
- `app/api/admin/renewals/[id]/interest/route.ts`
- `app/api/admin/settings/bank/route.ts`
- `app/api/admin/settings/contact/route.ts`
- `app/api/admin/settings/prices/route.ts`

### Notifications, maintenance, integrations
- `app/api/admin/notifications/diagnostics/route.ts`
- `app/api/admin/notifications/process/route.ts`
- `app/api/admin/notifications/retry/route.ts`
- `app/api/cron/payment-reminders/route.ts`
- `app/api/maintenance/notification-diagnostics/route.ts`
- `app/api/maintenance/whatsapp-templates/route.ts`
- `app/api/webhooks/whatsapp/route.ts`

## Supabase migration filenames

These migrations must be read and mapped to D1 behavior before schema design is considered complete.

- `202609130001_accounting_integrity.sql`
- `202609170001_withdrawals_skyline.sql`
- `202609170002_price_grid_atomic.sql`
- `202609170003_payment_decisions_atomic.sql`
- `202609170004_document_workflows_atomic.sql`
- `202609170005_partner_submission_drafts.sql`
- `202609170006_stable_insurer_history.sql`
- `202609170007_admin_functional_guards.sql`
- `202609170008_storage_retention.sql`
- `202609170009_admin_requests_pagination.sql`
- `202609170010_assignment_outbox.sql`
- `202609240001_retire_nationality_pricing.sql`
- `20260924124540_client_refunds.sql`
- `20260930135042_direct_request_deduplication.sql`
- `20261009115343_business_conflicts_no_retry.sql`
- `20261101154112_payment_reminders.sql`
- `20261117132643_bulk_partner_price_grid.sql`
- `20261117135615_bulk_prices_reuse_existing_ranges.sql`
- `20261207130238_prevent_duplicate_insurance_requests.sql`
- `20261207131257_weekly_cancelled_request_cleanup.sql`
- `20261207132558_activate_weekly_cancelled_archives.sql`
- `20261207133033_prevent_archived_request_id_reuse.sql`
- `20261207134708_expand_admin_partner_search.sql`
- `20261209144423_notification_delivery_tracking.sql`
- `20261209162550_manual_policy_notification.sql`

## Next verification steps

1. Read every source route and its imported helpers; record method, auth/role checks, D1-relevant queries, storage operations, notification side effects and response shape.
2. Read the 25 migration files listed above; identify tables, indexes, constraints, triggers, functions and cron behavior. (The tree scan counted 29 migration paths overall; this explicit list is the domain set surfaced in the source inventory output and must be reconciled against the live tree before final schema planning.)
3. Obtain an approved, read-only production export and reconcile row counts, relationships, storage object metadata and auth users. Do not put secrets or personal data into Git.
4. Implement route parity in preview, then test each path and negative authorization cases before any production cutover.
5. Keep production on its current backend until rollback, DNS, auth/session, storage and financial reconciliation plans are approved.
