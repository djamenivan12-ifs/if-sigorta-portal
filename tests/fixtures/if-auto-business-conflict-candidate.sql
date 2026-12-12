-- Candidate only: isolated CI or staging, never execute against production.
-- Preserve function ownership, permissions, security mode and settings.
-- Only explicitly raised business conflicts change. Native serialization
-- failures and lock errors retain their original SQLSTATE.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $fix$
DECLARE sig text; target regprocedure; original text; corrected text;
BEGIN
 FOREACH sig IN ARRAY ARRAY[
 'public.set_if_auto_enabled(uuid,boolean,bigint)',
 'public.if_auto_guard_request()',
 'public.prepare_if_auto_purchase(uuid,uuid,text,numeric,numeric,numeric,timestamptz)',
 'public.complete_if_auto_job(uuid,uuid,uuid,date,date,jsonb)',
 'public.guard_if_auto_manual_commitment()',
 'public.guard_if_auto_manual_withdrawal()',
 'public.if_auto_lock_unchanged_company(uuid)',
 'public.guard_if_auto_company_change()'
 ] LOOP
  target:=to_regprocedure(sig);
  IF target IS NULL THEN RAISE EXCEPTION 'Required IF AUTO routine missing: %',sig; END IF;
  original:=pg_get_functiondef(target);
  corrected:=regexp_replace(original,'(errcode\s*=\s*)''40001''','\1''PT409''','gi');
  IF corrected IS DISTINCT FROM original THEN EXECUTE corrected; END IF;
  IF pg_get_functiondef(target) ~* 'errcode\s*=\s*''40001''' THEN RAISE EXCEPTION 'Uncorrected business conflict: %',sig; END IF;
 END LOOP;
END $fix$;
NOTIFY pgrst,'reload schema';
COMMIT;
