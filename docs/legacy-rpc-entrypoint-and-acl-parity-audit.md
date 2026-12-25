# RPC migration lineage and legacy entry-point audit

**Scope:** static review of `supabase/migrations/20261207130238_prevent_duplicate_insurance_requests.sql` on `develop`, with a migration-parity focus. No SQL was applied and no tests were run.

## Observed behavior

The migration does not replace the original request-creation functions in place. It renames them to:

- `create_direct_request_before_period_dedup(uuid,jsonb,uuid,jsonb,jsonb)`
- `create_partner_request_before_period_dedup(uuid,uuid,uuid,jsonb,jsonb,uuid,jsonb,jsonb)`

It then creates new functions under the original names. The new wrappers call `find_same_insurance_request` before delegating to the renamed implementation when no duplicate exists or when a submission replay must be validated.

The migration explicitly revokes `PUBLIC`, `anon`, and `authenticated` and grants `service_role` execution on the new lookup and wrapper functions. It does **not** explicitly revoke privileges from the renamed legacy functions after renaming them.

In PostgreSQL, renaming a function does not itself remove its existing ACL grants. Therefore, any execution grants that existed on the original functions should be assumed to follow the renamed functions until verified or explicitly revoked. This is not proof of an externally exploitable endpoint: the migration's new names and service-role-only grants are visible in source, but the prior ACL state and live PostgREST exposure were not queried in this review.

## Migration and D1 implications

1. **Treat wrapper and implementation as separate trust-boundary layers.** The wrapper enforces period deduplication; the legacy implementation performs the underlying creation. A direct call to the legacy function would bypass the wrapper's new duplicate check.
2. **Verify the effective PostgreSQL ACLs.** Inspect `pg_proc`/`information_schema` privileges for both renamed functions and confirm which roles can execute them. If no caller should use the legacy names directly, explicitly revoke execution from `PUBLIC`, `anon`, and `authenticated`; retain only the narrowest required internal privilege.
3. **Search all callers before removing or renaming legacy functions.** Confirm application code, scheduled jobs, tests, and operational scripts call only the new wrapper names. Keep a rollback plan before dropping any legacy function.
4. **Do not port the legacy functions as public D1 endpoints.** In the D1 design, expose one server-controlled creation operation that performs authentication/partner checks, duplicate serialization, replay validation, and request creation in a single documented transaction boundary.
5. **Test concurrent creation through every route.** Simultaneous direct and partner requests with the same normalized passport/Kimlik and policy period must not create two active dossiers; replaying a submission UUID must preserve payload mismatch checks.

## Verification checklist

- [ ] Query live ACLs for both renamed functions and the wrappers.
- [ ] Confirm PostgREST/schema exposure and enumerate all callers of the legacy names.
- [ ] Confirm whether the old functions are still needed for internal delegation only.
- [ ] Add an explicit privilege-revocation migration if the live ACL review confirms unnecessary grants.
- [ ] Add concurrency and replay tests against the eventual D1 transaction/locking implementation.

## Limits

This finding is based on migration source only. No live ACL query, PostgREST inspection, runtime test, D1 test, deployment, or production mutation was performed. Do not treat the ACL concern as confirmed exposure until live grants and endpoint reachability are verified.
