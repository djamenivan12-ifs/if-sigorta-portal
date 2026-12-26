# Runtime impact of Supabase storage quota restriction

Date: 2026-12-24  
Evidence: Vercel production runtime error aggregation, last 7 days. Read-only; no changes.

## Confirmed impact

The current production deployment is marked READY, but runtime errors prove that Supabase's storage quota restriction is affecting more than file uploads:
- 16 authentication errors on `/middleware` with `AuthApiError` and code path `exceed_storage_size_quota`;
- 15 errors on `/api/contact-settings` while retrieving public WhatsApp settings;
- 5 errors on `/api/tracking` while rate limiting;
- 1 cancelled-financial-archive failure on `/admin/dashboard`;
- an additional dashboard data-unavailable error was recorded during the 7-day window.

The latest deployment involved is `dpl_7yLhYRstrnuZR2WJYYU9qXis4UZw`, branch `develop`, commit `4749d6167250fa1f7e48794e11a9f8bee661ea55`.

The key conclusion: this is not just a cosmetic Storage warning. The restriction blocks Auth and multiple API paths, so deleting a few files or changing only the upload code will not necessarily restore the application while the provider restriction remains active.

## Fastest safe next action

The owner must authorize one of two paths:
1. **Budget-preserving attempt:** perform a final object-level verification of a cleanup manifest and delete only explicitly approved, confirmed-obsolete objects through the Storage API; then verify whether Supabase lifts the restriction. The current read-only candidate estimate is 85 objects / 130.87 MiB, but this does not guarantee immediate restoration.
2. **Fastest provider-side recovery:** approve a temporary Supabase paid-plan upgrade if acceptable, then restore service and migrate to Cloudflare in a controlled way. This exceeds the previously stated approximate $5/month budget and must not be initiated without explicit approval.

No production action has been taken. The full D1/R2 migration is not an emergency toggle and should proceed in parallel only in an isolated branch/environment.
