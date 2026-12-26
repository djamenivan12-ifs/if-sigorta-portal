# Checked-in schema fixture validation

**Result:** passed on 2026-12-26 against the four fixture files on `develop`.

- Fixtures parsed: 4
- Tables represented: 16
- Distinct table/column pairs represented: 170
- Conflicting declared `format` or `type` values across fixtures: 0
- Required columns missing from their own fixture's `properties`: 0

This validation was run against the checked-in files retrieved from the repository. The validator itself is committed at `worker/scripts/validate-schema-contract.cjs` on `rebuild/cloudflare-first`; it has not yet been executed from a local checkout of that branch.

## Run locally

From the repository root:

```sh
node cloudflare-rebuild/worker/scripts/validate-schema-contract.cjs
```

## What this proves — and what it does not

It proves the four existing fixtures are parseable and internally consistent for required fields and any type/format metadata they declare. It does **not** prove that they cover all production tables, columns, constraints, policies, triggers, functions, auth users, storage objects, or operational data. It is not a complete D1 schema and must not be treated as a migration-ready export.

## Next required source of truth

Obtain a read-only schema export from the current database and compare it against this fixture inventory before generating executable D1 migrations. Separately inventory and verify object bytes in private R2 before any storage cutover. Keep the existing production site and database untouched until parity checks and restore tests pass.
