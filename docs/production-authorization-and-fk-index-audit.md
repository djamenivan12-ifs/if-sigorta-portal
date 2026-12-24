# Production authorization and foreign-key index follow-up

Date: 2026-12-24  
Project: `ozsvvvuoxberghwhcect`  
Branch: `migration/cloudflare-d1-audit`

## Scope

Read-only inspection of PostgreSQL function ACLs, RLS policies, schema privileges, and foreign-key index coverage. No application rows, credentials, document contents, or secret values were queried. No production changes were made.

## Function execution privileges

Focused inspection of core application RPCs found their ACLs generally limited to `postgres` and `service_role`; `anon` and `authenticated` do not have EXECUTE on the sampled functions. The sampled list includes accounting writes, admin request paging, policy adoption, request assignment, archive/document/notification queue routines, direct and partner request creation, payment decisions, and rate-limit consumption.

Notable security property:
- `consume_api_rate_limit(text,text,integer,integer)` is marked `SECURITY DEFINER`, but the inspected ACL shows execute for `postgres` and `service_role`, not `anon` or `authenticated`.
- Most sampled application routines are not marked `SECURITY DEFINER`.
- `dispatch_cancelled_archives()` appeared executable only by `postgres` in its explicit ACL, consistent with the cron job invoking it as postgres.

This was a targeted sample, not a complete audit of every public function, overloaded signature, default privilege, or exposed RPC. Before migration/cutover, produce a full function ACL report and compare it with actual API call sites. Do not broaden execute grants in D1 or expose internal operations to browsers.

## RLS policies and table grants

The live catalog reports 44 public base tables with RLS enabled, 22 of them with policies, and 22 with no policy rows.

The 22 policy-bearing tables include:
- service-role-only `ALL` policies for archive, cleanup, notification, payment decision, workflow, and refund support tables;
- authenticated users may read their own `agent_profiles` row via `auth.uid() = user_id`;
- public read-only policies for geographic lookup tables (`provinces`, `districts`, `neighborhoods`);
- public read-only access to active `insurance_prices`.

The `information_schema.role_table_grants` view reports broad table privilege types for `anon` across 24 public tables, and for `authenticated` across 24 tables. This must be interpreted together with RLS, effective grants, Data API exposure, and policies. Because RLS is enabled, broad SQL grants alone do not establish that clients can read or mutate protected rows; conversely, migration must not assume RLS substitutes for all authorization checks.

Recommended follow-up before production cutover:
1. Export exact effective grants and policies table by table, including default privileges and API-exposed schemas.
2. Verify no sensitive table has an unintended policy or bypass path.
3. Keep all D1 reads/writes behind server-side authorization and explicit actor/partner scoping.
4. Use least-privilege service bindings and never ship server credentials to the browser.

## Schema privileges

The inspected roles `anon`, `authenticated`, and `service_role` have USAGE but not CREATE on the `public`, `auth`, `storage`, and `extensions` schemas. This is metadata only and not a full privilege review of every object or role.

## Foreign-key index coverage

A corrected catalog query returned 12 foreign keys whose referencing columns do not appear to have a matching leading index according to the query's conservative test:

- `activity_logs(user_id)` → `auth.users(id)`
- `clients(district_id)` → `districts(id)`
- `clients(neighborhood_id)` → `neighborhoods(id)`
- `clients(province_id)` → `provinces(id)`
- `insurance_company_deposits(insurance_company_id)` → `insurance_companies(id)`
- `insurance_renewals(renewed_request_id)` → `insurance_requests(id)`
- `insurance_requests(insurance_company_id)` → `insurance_companies(id)`
- `insurance_requests(insurance_cost_rate_id)` → `insurance_cost_rates(id)`
- `insurance_requests(nationality_rate_id)` → `insurance_nationality_rates(id)`
- `payment_decision_operations(payment_id)` → `payments(id)`
- `payment_decision_operations(request_id)` → `insurance_requests(id)`
- `request_notes(user_id)` → `auth.users(id)`

This is an index-coverage signal, not a recommendation to add indexes blindly. Some foreign keys may be low-volume or covered by a wider index in a way the conservative test does not recognize; inspect workload and leading-column order before proposing any index. D1/SQLite index design should be based on expected query patterns and integrity checks.

## D1 migration implications

- PostgreSQL RLS policies and `auth.uid()` are not portable as-is. Reimplement the same actor and tenant/partner scope in trusted server code.
- PostgreSQL function ACLs become server-route or Worker authorization contracts; map each RPC to an explicit internal-only or authenticated operation.
- Preserve the service-only boundary around queue claim/finish operations, archive tokens, payment decisions, and accounting writes.
- Use tests that assert both allowed and denied access for admin, agent, partner, public visitor, and service worker roles.
- Add indexes only after mapping the highest-value query filters and foreign-key access patterns; avoid a mechanical copy of every PostgreSQL index.

## Limitations

- Function ACL inspection was limited to a focused set of application routines, not all functions.
- Grant summary used information_schema and was not a complete effective-permission proof.
- Foreign-key index coverage used a conservative leading-column check; verify each candidate against complete index definitions and production query plans before any change.
- No production write, migration, deployment, policy update, or index creation was performed.
