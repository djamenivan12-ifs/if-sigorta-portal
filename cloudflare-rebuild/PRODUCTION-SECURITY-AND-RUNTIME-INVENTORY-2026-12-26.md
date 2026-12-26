# Production security and runtime inventory — 2026-12-26

Read-only metadata checks from the connected Supabase production project. No configuration was changed.

## Active Edge Functions reported

| Function | Status | JWT verification | Migration relevance |
|---|---|---|---|
| `if-document-copy-cleanup` | ACTIVE | disabled at platform flag | Document copy cleanup; inspect code-level token verification before replacement. |
| `if-retention-cleanup` | ACTIVE | disabled at platform flag | Retention workflow; preserve its own request authentication and lease/token guards. |
| `archive-cancelled-requests` | ACTIVE | disabled at platform flag | Cancelled-request archive and delete pipeline; preserve archive verification before any delete. |

**Security interpretation:** `verify_jwt=false` does not by itself prove an endpoint is exposed without protection; the function may verify a signed token or secret in its code. But it means platform JWT enforcement is not the guard. Source code and schedules must be inspected before replacing or disabling these functions. Do not turn off existing functions during migration rehearsal.

## Supabase Advisor warnings returned

1. **Leaked password protection disabled** in Supabase Auth. This is a real security-hardening item for the current auth system. It is not necessary to change it as part of a read-only migration audit, but should be considered separately.
2. **RLS initialization-plan warning** on policy `Agent can read own profile` in `public.agent_profiles`; the policy re-evaluates auth/current_setting functions per row. This is a performance warning, not evidence of an authorization bypass.
3. **Extensions in public schema:** `btree_gist` and `unaccent`. Treat as migration compatibility requirements; do not assume equivalent PostgreSQL extensions exist in D1. Replace the specific exclusion/search behavior at application/schema level and test it.

Advisor security, performance and health categories returned as complete. Only warnings returned by the requested threshold are recorded here; this is not a statement that the database has zero informational findings.

## Generated schema type snapshot

The generated public schema TypeScript snapshot is saved at:
`cloudflare-rebuild/exports/production-public-database.types.md`

It contains table Row/Insert/Update types and generated relationship metadata, not actual row values. It is useful for checking application types and table columns, but it is not a substitute for constraints, indexes, RLS policies, trigger/function bodies, Storage object inventory or a transactional backup.

## Next actions

- Inspect all three active Edge Function implementations and their schedules, secrets and token checks.
- Extract RLS policy expressions and grants for every table; the table inventory's `RLS enabled` flag is not enough to validate access.
- Reconcile generated types, live metadata and the repository's final SQL migration definitions.
- Keep the production configuration unchanged until parity tests and a rollback plan pass.
