# Production partner workflows and pricing RPC audit — 2026-12-26

Read-only inspection of deployed PostgreSQL routine definitions and EXECUTE grants. No business functions were executed and no production rows were changed or exported.

## Partner request creation and replay safety

`create_partner_request` verifies that the actor is an authenticated user with role `partner`, is linked to the specified partner, and that the partner is active. It serializes the partner/submission ID, checks prior operations and delegates to the guarded implementation. If a matching identity/insurance period exists, it reuses only a dossier belonging to that same partner; a direct request or another partner's request results in a generic conflict message rather than disclosure.

`create_partner_request_before_period_dedup` repeats the partner/actor/active check, locks on partner plus submission ID, and treats an exact same-actor/same-payload replay as idempotent. Reuse of the same submission ID with changed actor or payload is a conflict. It validates an existing client's name and birth date, creates the request and document metadata, records an activity event, inserts the operation result, and removes the associated draft.

**Migration requirements:** enforce partner ownership server-side on every call; preserve submission idempotency and payload equality; atomically persist request, client, document metadata, activity log, operation result and draft removal. Test cross-partner identity matches and same-key altered-payload retries. The deployed partner request document validation appears less strict than the direct-request path (e.g. the visible checks do not apply all direct-path MIME, size, and required-document rules); record and deliberately resolve this difference rather than silently assuming the paths are identical.

## Partner draft

`save_partner_draft` verifies the active partner and actor linkage, requires a JSON object up to 32 KiB, uses an expected-version compare-and-swap, increments the version, and expires drafts after seven days. A mismatch returns a conflict.

**Migration requirements:** retain partner scoping, size limit, version conflict handling and expiry. Do not allow a stale browser tab to overwrite a newer draft.

## Partner request listing and admin request listing

`partner_requests_page` verifies active partner ownership and actor role, scopes every row to that partner and source='partner', applies status/search filters and returns 20-row pages. It exposes a deliberately reduced request/client projection.

`admin_requests_page` accepts only admin or agent actors. Admins can see all requests; agents see unassigned requests and requests assigned to themselves. It supports status/source/duration/nationality/date/agent/search filters, uses Istanbul-local day boundaries, and returns 20-row pages plus the nationality filter values.

**Migration requirements:** implement role and row-level scope in the Worker, never trust a browser-supplied actor or partner ID; reproduce the field projection and Istanbul date semantics. Test that an agent cannot query another agent's assigned dossiers and a partner cannot enumerate another partner's requests.

## Price-grid reads and writes

`price_grid_snapshot` returns ordered rows containing ID, age bounds, one-/two-year prices and active flag, for either the public grid or a specific partner. `all_partner_price_snapshot` returns all partners, active flags, their grids and a revision hash.

`save_price_grid`:
- accepts JSON arrays with 1–200 submitted ranges and a separate expected snapshot;
- locks the target grid table and partner row where relevant;
- compares the expected snapshot with current state and rejects stale writes;
- validates integer ages, numeric prices, boolean active state, duplicate/foreign row IDs;
- updates, inserts, and for partner grids removes omitted rows;
- forces the relevant no-overlap exclusion constraint to be checked before returning.

`save_all_partner_price_grids` validates a new shared grid without IDs, locks partner membership and partner price rows, verifies a global revision, reuses row IDs for matching age bands and applies changes across partners within the transaction. The deployed function also notes a non-deferrable uniqueness constraint on partner plus age band; its order of operations must be preserved or replaced with a tested safe strategy.

**Migration requirements:** D1 has no PostgreSQL GiST exclusion constraints. Use transaction-serialized writes and explicitly validate active age ranges for overlap, uniqueness, nonnegative/valid prices and complete age-band semantics before commit. Implement optimistic revision checks for both individual and bulk editing. Add tests for stale snapshots, overlapping active ranges, insert/update/delete combinations, two concurrent administrators, and partner membership changes during bulk updates.

## Authorization grants

The inspected routines are not marked SECURITY DEFINER and the reported routine grants are to `service_role` and `postgres`; no anon/authenticated EXECUTE grants were shown in the result. The deployed routines often accept `p_actor` / `p_partner` arguments and verify them against `auth.users.raw_app_meta_data.role` and partner linkage.

**Security rule for Cloudflare:** caller-supplied IDs are not authentication. Derive actor identity from the verified session at the Worker boundary and enforce role/partner scope on every operation. Keep privileged database/service credentials server-side only.

## Follow-up items

- Inspect remaining partner pricing tables, insurer cost-rate updates and pricing-history triggers to map every side effect and audit record.
- Compare the complete live schema and migration history before designing D1 constraints; the production Postgres exclusion constraints need explicit SQLite-compatible equivalents and tests.
- Build tests from these invariants before any production cutover. No Cloudflare deploy, DNS change, production schema change, or data migration was performed.
