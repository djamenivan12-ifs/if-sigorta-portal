# Source export runbook (read-only, local-only)

This runbook prepares the source evidence required before authoring D1 domain migrations. It does not connect to the database itself and has not been executed against production.

## Safety rules

- Use a temporary, least-privilege database role with read-only access wherever possible.
- Never paste a database URL, password, API key, customer export, auth-user dump, document key list, or private object URL into GitHub, chat, or a ticket.
- Keep exports in an encrypted local folder outside the repository. Do not place exports under the repo root.
- Do not export `auth.users` records or session/token tables. Auth inventory must be aggregate counts plus reviewed behavior notes.
- Do not run INSERT, UPDATE, DELETE, ALTER, DROP, TRUNCATE, or storage mutation statements during inventory.
- If any query fails due to permissions or schema differences, record the error and stop; do not silently omit the section.

## Phase A — capture schema only

Use a trusted local PostgreSQL client. Supply the connection string through a local environment variable or secret manager, not as a literal in shell history. Ensure the source role is read-only.

Example for PowerShell after setting `$env:SOURCE_DATABASE_URL` privately in the current shell:

```powershell
# Keep output outside the repository. This exports definitions, not table data.
pg_dump --schema-only --no-owner --no-privileges --schema=public --dbname="$env:SOURCE_DATABASE_URL" --file="$HOME\ifsigorta-source-schema.sql"
```

Review the output locally. Schema-only exports can still reveal internal table/column names, so do not publish the raw file without security review. If the local PostgreSQL client is unavailable, use the Supabase SQL Editor and save query results privately instead.

## Phase B — inventory metadata

1. Run `docs/verification-supabase.sql` using a read-only connection.
2. Run `cloudflare-rebuild/exports/read-only-inventory-supplement.sql`.
3. Record the export timestamp and tool versions.
4. Record exact table row counts and aggregate status totals. The first query in the supplement generates count SQL; copy and run those generated SELECT statements separately.
5. Record constraints, foreign keys, enum values, indexes, RLS policies, triggers and routines.
6. Record all errors or inaccessible objects; do not mark the inventory complete while any expected area is unresolved.

## Phase C — data and storage manifest (do not commit raw exports)

For each table, record only metadata in `templates/data-manifest.csv`: schema/table name, export format, exact row count, UTC timestamp, method, SHA-256, completeness and exclusions. Never place row contents in this manifest.

For object storage, first generate a private inventory locally. Record object count, total bytes, content-type distribution and checksum availability by bucket. Do not publish raw object keys or customer-linked paths. The existing inventory has already indicated roughly 1.067 GB across private buckets; reconcile this prior estimate against a fresh inventory rather than assuming it is unchanged.

For each relationship, record the source/target table and column, relationship type, whether enforced by the database, and orphan count. Use `templates/relationships.csv`.

## Phase D — consistent data snapshot

Only after schema review, agree on a consistent snapshot method that does not interrupt live writes. Prefer a managed database snapshot or transactionally consistent export. Do not use a sequence of unrelated live table exports as if they were one point-in-time snapshot.

Before copying any real data into preview:
- confirm legal/operational authorization and retention requirements;
- exclude credentials, sessions, and secrets;
- use encrypted transport and encrypted storage;
- restrict access to the smallest possible group;
- scrub direct identifiers for workflow testing unless real values are strictly necessary;
- calculate checksums and preserve source-to-target ID mappings where transformations are required.

## Phase E — handoff criteria

The source inventory is ready for D1 schema design only when:
- all public tables and relevant schema objects are accounted for;
- exact table counts and export timestamps are recorded;
- foreign-key relationships and existing orphans are documented;
- every RLS policy, trigger, routine, exclusion constraint and extension dependency has a disposition;
- Auth behavior and role linkage are understood without exporting secrets;
- storage buckets, object counts/bytes, metadata and retention rules are reconciled;
- unresolved gaps are explicitly listed.

## Stop condition

Do not create production D1 tables, import data, enable writes, deploy public API routes, or change DNS based only on this runbook. It is a checklist, not evidence that any export has occurred.
