-- READ ONLY inventory supplement for the IF Sigorta Cloudflare rebuild.
-- Run in Supabase SQL Editor with sufficient read permissions.
-- Export aggregate metadata only. Do NOT export auth.users rows, passwords, tokens,
-- raw customer data, document paths, or secrets into GitHub.
-- Save results locally in a private folder and review before sharing.

-- 1) Exact row counts by public table (may scan large tables).
select format(
  'select %L as table_name, count(*)::bigint as row_count from %I.%I;',
  schemaname || '.' || tablename, schemaname, tablename
) as read_only_count_sql
from pg_tables
where schemaname = 'public'
order by tablename;
-- Copy and run the generated SELECT statements separately if exact counts are needed.
-- Avoid estimated counts as migration acceptance evidence.

-- 2) Foreign keys and their delete/update behavior.
select
  ns.nspname as source_schema,
  src.relname as source_table,
  sa.attname as source_column,
  nt.nspname as target_schema,
  tgt.relname as target_table,
  ta.attname as target_column,
  con.conname as constraint_name,
  pg_get_constraintdef(con.oid) as definition,
  con.convalidated as validated
from pg_constraint con
join pg_class src on src.oid = con.conrelid
join pg_namespace ns on ns.oid = src.relnamespace
join pg_class tgt on tgt.oid = con.confrelid
join pg_namespace nt on nt.oid = tgt.relnamespace
join lateral unnest(con.conkey) with ordinality sk(attnum, ord) on true
join lateral unnest(con.confkey) with ordinality tk(attnum, ord) on tk.ord = sk.ord
join pg_attribute sa on sa.attrelid = src.oid and sa.attnum = sk.attnum
join pg_attribute ta on ta.attrelid = tgt.oid and ta.attnum = tk.attnum
where con.contype = 'f' and ns.nspname = 'public'
order by source_table, constraint_name, sk.ord;

-- 3) Enum types and values (important for status/role mapping).
select n.nspname as schema_name, t.typname as enum_name, e.enumsortorder, e.enumlabel
from pg_type t
join pg_enum e on e.enumtypid = t.oid
join pg_namespace n on n.oid = t.typnamespace
where n.nspname = 'public'
order by enum_name, e.enumsortorder;

-- 4) Extensions that may affect compatibility (e.g. GiST/exclusion constraints).
select extname, extversion from pg_extension order by extname;

-- 5) Exclusion constraints: D1 does not support PostgreSQL EXCLUDE constraints.
select ns.nspname as schema_name, cls.relname as table_name,
       con.conname as constraint_name, pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class cls on cls.oid = con.conrelid
join pg_namespace ns on ns.oid = cls.relnamespace
where con.contype = 'x' and ns.nspname = 'public'
order by table_name, constraint_name;

-- 6) Sequences and ownership/defaults (identity/serial compatibility).
select sequence_schema, sequence_name, data_type, start_value, minimum_value,
       maximum_value, increment, cycle_option
from information_schema.sequences
where sequence_schema = 'public'
order by sequence_name;

-- 7) Aggregate Auth counts only. Do not select any individual auth.users records.
-- Run only if the SQL role is allowed to read auth.users.
select 'users_total' as metric, count(*)::bigint as value from auth.users
union all
select 'users_confirmed', count(*)::bigint from auth.users where email_confirmed_at is not null
union all
select 'users_with_phone', count(*)::bigint from auth.users where phone is not null
union all
select 'users_disabled_or_banned', count(*)::bigint from auth.users
where coalesce(banned_until, 'epoch'::timestamptz) > now();

-- 8) RLS policy inventory already covered by docs/verification-supabase.sql.
-- Run both scripts and keep the raw output private. Never commit exports containing
-- personal data or storage object keys. Commit only reviewed aggregate metadata.
