-- STAGING ONLY: zgqbjbrsagsbliemytqo. Never run on production.
-- Metadata/queue foundation only: no archive finalizer, storage bucket, dispatch,
-- scheduler or destructive refund-history exception. Missing snapshot dependencies
-- must be aligned and a complete immutable financial archive design reviewed first.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.if_auto_settings,public.if_auto_jobs,public.if_auto_purchase_intents,public.insurance_companies,public.insurance_requests,public.clients IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready)<>1
 OR EXISTS(SELECT 1 FROM public.if_auto_settings WHERE enabled OR worker_ready)
 OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY')
 OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents)
 OR to_regclass('public.cancelled_request_archives') IS NOT NULL
 OR to_regclass('public.cancelled_archive_queue') IS NOT NULL
 OR to_regprocedure('public.dispatch_cancelled_archives()') IS NOT NULL
 OR to_regprocedure('public.finalize_cancelled_archive(uuid,jsonb,text,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'empty closed synthetic staging required'; END IF;
END $guard$;
CREATE TABLE public.cancelled_request_archives (
 id uuid PRIMARY KEY, request_code text NOT NULL, storage_path text NOT NULL UNIQUE,
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'), has_financial boolean NOT NULL,
 archived_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.cancelled_archive_files (
 archive_id uuid REFERENCES public.cancelled_request_archives(id) ON DELETE RESTRICT,
 bucket_id text NOT NULL, storage_path text NOT NULL, PRIMARY KEY(archive_id,bucket_id,storage_path)
);
CREATE TABLE public.cancelled_archive_queue (
 request_id uuid PRIMARY KEY REFERENCES public.insurance_requests(id) ON DELETE CASCADE,
 queued_at timestamptz NOT NULL DEFAULT clock_timestamp(), leased_at timestamptz, attempts integer NOT NULL DEFAULT 0,
 last_error text
);
CREATE TABLE public.cancelled_archive_tokens (
 token_hash text PRIMARY KEY, expires_at timestamptz NOT NULL, used_at timestamptz
);
ALTER TABLE public.cancelled_request_archives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cancelled_archive_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cancelled_archive_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cancelled_archive_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY archive_service ON public.cancelled_request_archives TO service_role USING(true) WITH CHECK(true);
CREATE POLICY archive_files_service ON public.cancelled_archive_files TO service_role USING(true) WITH CHECK(true);
CREATE POLICY archive_queue_service ON public.cancelled_archive_queue TO service_role USING(true) WITH CHECK(true);
CREATE POLICY archive_tokens_service ON public.cancelled_archive_tokens TO service_role USING(true) WITH CHECK(true);
REVOKE ALL ON public.cancelled_request_archives,public.cancelled_archive_files,public.cancelled_archive_queue,public.cancelled_archive_tokens FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.cancelled_request_archives,public.cancelled_archive_files,public.cancelled_archive_queue,public.cancelled_archive_tokens TO service_role;

CREATE INDEX cancelled_archive_file_lookup ON public.cancelled_archive_files(bucket_id,storage_path);
CREATE FUNCTION public.prevent_archived_request_id_reuse() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cancelled_request_archives WHERE id=NEW.id) THEN
  RAISE EXCEPTION 'Archived submission. Start a new request.' USING ERRCODE='PDU02';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.prevent_archived_request_id_reuse() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER prevent_archived_request_id_reuse BEFORE INSERT OR UPDATE OF id ON public.insurance_requests
FOR EACH ROW EXECUTE FUNCTION public.prevent_archived_request_id_reuse();
CREATE FUNCTION public.guard_if_auto_archive_queue()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 -- Never silently delete purchase intents to satisfy archival foreign keys.
 -- Cancelled dossiers with any durable intent require manual archive review.
 IF EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=NEW.request_id)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=NEW.request_id AND state='reserved') THEN
  RETURN NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_archive_queue_guard BEFORE INSERT ON public.cancelled_archive_queue
 FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_archive_queue();
CREATE VIEW public.if_auto_archive_review WITH (security_invoker=true) AS
 SELECT r.id AS request_id,j.state AS job_state,i.state AS intent_state,i.posted_at IS NOT NULL AS posted
 FROM public.insurance_requests r JOIN public.if_auto_jobs j ON j.request_id=r.id
 LEFT JOIN public.if_auto_purchase_intents i ON i.job_id=j.id
 WHERE r.status='cancelled' AND (j.state='reserved' OR i.job_id IS NOT NULL);
REVOKE ALL ON public.if_auto_archive_review FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.if_auto_archive_review TO service_role;
REVOKE ALL ON FUNCTION public.guard_if_auto_archive_queue() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_if_auto_archive_queue() TO service_role;
-- Keep archived-ID enforcement accessible only to the trusted backend.
GRANT EXECUTE ON FUNCTION public.prevent_archived_request_id_reuse() TO service_role;
-- No archive writer has been enabled. Prevent direct service-role mutation of
-- the metadata index until verified storage/finalization is implemented.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.cancelled_request_archives,public.cancelled_archive_files,public.cancelled_archive_tokens FROM service_role;
DO $verify$
DECLARE archived_id uuid:=gen_random_uuid(); msg text;
BEGIN
 BEGIN
  INSERT INTO public.cancelled_request_archives(id,request_code,storage_path,sha256,has_financial)
  VALUES(archived_id,'SYNTHETIC-ARCHIVE',archived_id::text||'/'||repeat('0',64)||'.json',repeat('0',64),true);
  BEGIN
   INSERT INTO public.insurance_requests(id) VALUES(archived_id);
   RAISE EXCEPTION 'archived ID accepted';
  EXCEPTION WHEN SQLSTATE 'PDU02' THEN
   GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT;
   IF msg<>'Archived submission. Start a new request.' THEN RAISE; END IF;
  END;
  RAISE EXCEPTION USING ERRCODE='PZ001',MESSAGE='synthetic archive test rollback';
 EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.cancelled_request_archives) OR EXISTS(SELECT 1 FROM public.insurance_requests)
 THEN RAISE EXCEPTION 'synthetic archive data remains'; END IF;
END $verify$;
NOTIFY pgrst,'reload schema';
COMMIT;
