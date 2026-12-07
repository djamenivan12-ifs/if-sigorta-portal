BEGIN;
SET LOCAL lock_timeout='5s';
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
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('cancelled-request-archives','cancelled-request-archives',false,10485760,ARRAY['application/json']);

CREATE FUNCTION public.cancelled_request_snapshot(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE r public.insurance_requests%ROWTYPE; result jsonb; items jsonb; table_name text;
BEGIN
 SELECT * INTO r FROM public.insurance_requests WHERE id=p_id AND status='cancelled';
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('version',1,'request',to_jsonb(r),'client',to_jsonb(c)) INTO result FROM public.clients c WHERE c.id=r.client_id;
 FOREACH table_name IN ARRAY ARRAY['payments','client_refunds','uploaded_documents','insurance_policies','insurance_renewals','activity_logs','request_notes','workflow_operations','payment_decision_operations','notification_outbox','payment_reminders'] LOOP
  EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),''[]''::jsonb) FROM public.%I t WHERE request_id=$1',table_name) INTO items USING p_id;
  result:=result||jsonb_build_object(table_name,items);
 END LOOP;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb) INTO items FROM public.partner_submission_operations t WHERE t.submission_id=p_id OR t.result->>'requestId'=p_id::text;
 RETURN result||jsonb_build_object('partner_submission_operations',items);
END $$;

CREATE FUNCTION public.finalize_cancelled_archive(p_id uuid,p_snapshot jsonb,p_path text,p_sha256 text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE current_snapshot jsonb;
BEGIN
 -- These short write locks close races with child updates/inserts and contact edits.
 -- Plain SELECTs remain available; lock timeout makes a busy database retry later.
 SET LOCAL lock_timeout='3s';
 LOCK TABLE public.insurance_requests,public.clients,public.payments,public.client_refunds,
 public.uploaded_documents,public.insurance_policies,public.insurance_renewals,public.activity_logs,
 public.request_notes,public.workflow_operations,public.payment_decision_operations,
 public.notification_outbox,public.payment_reminders,public.partner_submission_operations IN SHARE ROW EXCLUSIVE MODE;
 IF EXISTS(SELECT 1 FROM public.cancelled_request_archives WHERE id=p_id) THEN RETURN true; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.cancelled_archive_queue WHERE request_id=p_id) THEN RAISE EXCEPTION 'Request not queued' USING ERRCODE='PT409'; END IF;
 current_snapshot:=public.cancelled_request_snapshot(p_id);
 IF current_snapshot IS NULL OR current_snapshot IS DISTINCT FROM p_snapshot THEN RAISE EXCEPTION 'Dossier changed during archive' USING ERRCODE='PT409'; END IF;
 IF p_sha256 IS NULL OR p_sha256 !~ '^[a-f0-9]{64}$' OR p_path IS DISTINCT FROM p_id::text||'/'||p_sha256||'.json'
 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='cancelled-request-archives' AND name=p_path) THEN
  RAISE EXCEPTION 'Verified archive required' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.cancelled_request_archives(id,request_code,storage_path,sha256,has_financial)
 VALUES(p_id,p_snapshot->'request'->>'request_code',p_path,p_sha256,
 jsonb_array_length(p_snapshot->'payments')>0 OR jsonb_array_length(p_snapshot->'client_refunds')>0 OR jsonb_array_length(p_snapshot->'insurance_policies')>0);
 INSERT INTO public.cancelled_archive_files(archive_id,bucket_id,storage_path)
 SELECT p_id,'insurance-documents',d->>'storage_path' FROM jsonb_array_elements((p_snapshot->'uploaded_documents')||(p_snapshot->'insurance_policies')) d WHERE nullif(d->>'storage_path','') IS NOT NULL
 UNION SELECT p_id,'refund-proofs',f->>'proof_path' FROM jsonb_array_elements(p_snapshot->'client_refunds') f WHERE nullif(f->>'proof_path','') IS NOT NULL;
 -- The refund guard permits this one deletion path only after the archive index exists.
 DELETE FROM public.client_refunds WHERE request_id=p_id;
 DELETE FROM public.partner_submission_operations WHERE submission_id=p_id OR result->>'requestId'=p_id::text;
 DELETE FROM public.insurance_requests WHERE id=p_id AND status='cancelled';
 RETURN true;
END $$;
GRANT DELETE ON public.client_refunds TO service_role;
CREATE OR REPLACE FUNCTION public.guard_client_refund_history() RETURNS trigger
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM public.cancelled_request_archives a JOIN public.insurance_requests r ON r.id=a.id WHERE a.id=OLD.request_id AND r.status='cancelled') THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Refund history is permanent' USING ERRCODE='22023';
 END IF;
 IF (to_jsonb(NEW)-'voided_at'-'voided_by'-'void_reason') IS DISTINCT FROM (to_jsonb(OLD)-'voided_at'-'voided_by'-'void_reason') OR OLD.voided_at IS NOT NULL OR NEW.voided_at IS NULL THEN
  RAISE EXCEPTION 'Only a first, documented void is permitted' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.claim_document_cleanup() RETURNS SETOF public.document_preparations
LANGUAGE sql SECURITY INVOKER SET search_path=public,pg_temp AS $$
 UPDATE public.document_preparations SET state='deleting',leased_at=clock_timestamp() WHERE storage_path IN
 (SELECT p.storage_path FROM public.document_preparations p WHERE p.state<>'deleted' AND p.expires_at<=now() AND (p.state<>'deleting' OR p.leased_at<now()-interval '10 minutes')
 AND NOT EXISTS(SELECT 1 FROM public.uploaded_documents d WHERE d.storage_path=p.storage_path)
 AND NOT EXISTS(SELECT 1 FROM public.insurance_policies d WHERE d.storage_path=p.storage_path)
 AND NOT EXISTS(SELECT 1 FROM public.cancelled_archive_files a WHERE a.bucket_id='insurance-documents' AND a.storage_path=p.storage_path)
 ORDER BY p.created_at LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING *;
$$;
CREATE INDEX cancelled_archive_file_lookup ON public.cancelled_archive_files(bucket_id,storage_path);

CREATE FUNCTION public.claim_cancelled_archives() RETURNS SETOF public.cancelled_archive_queue
LANGUAGE sql SECURITY INVOKER SET search_path=public,pg_temp AS $$
 UPDATE public.cancelled_archive_queue SET leased_at=clock_timestamp(),attempts=attempts+1 WHERE request_id IN
 (SELECT q.request_id FROM public.cancelled_archive_queue q JOIN public.insurance_requests r ON r.id=q.request_id
 WHERE r.status='cancelled' AND (q.leased_at IS NULL OR q.leased_at<now()-interval '15 minutes') ORDER BY q.queued_at LIMIT 5 FOR UPDATE OF q SKIP LOCKED) RETURNING *;
$$;
CREATE FUNCTION public.consume_cancelled_archive_token(p_token text) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 UPDATE public.cancelled_archive_tokens SET used_at=clock_timestamp() WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') AND expires_at>now() AND used_at IS NULL;
 RETURN FOUND;
END $$;
-- Only the database scheduler can mint worker credentials. No permanent secret is sent.
CREATE FUNCTION public.dispatch_cancelled_archives() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE token text:=gen_random_uuid()::text||gen_random_uuid()::text;
BEGIN
 DELETE FROM public.cancelled_archive_tokens WHERE expires_at<now();
 DELETE FROM public.cancelled_archive_queue q USING public.insurance_requests r WHERE r.id=q.request_id AND r.status<>'cancelled';
 IF NOT EXISTS(SELECT 1 FROM public.cancelled_archive_queue WHERE leased_at IS NULL OR leased_at<now()-interval '15 minutes') THEN RETURN; END IF;
 INSERT INTO public.cancelled_archive_tokens(token_hash,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),now()+interval '5 minutes');
 PERFORM net.http_post(url:='https://ozsvvvuoxberghwhcect.supabase.co/functions/v1/archive-cancelled-requests',
 headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('token',token),timeout_milliseconds:=120000);
END $$;
CREATE FUNCTION public.queue_weekly_cancelled_archives() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 INSERT INTO public.cancelled_archive_queue(request_id) SELECT id FROM public.insurance_requests WHERE status='cancelled' ON CONFLICT DO NOTHING;
 PERFORM public.dispatch_cancelled_archives();
END $$;
REVOKE ALL ON FUNCTION public.cancelled_request_snapshot(uuid),public.finalize_cancelled_archive(uuid,jsonb,text,text),public.claim_cancelled_archives(),public.consume_cancelled_archive_token(text),public.dispatch_cancelled_archives(),public.queue_weekly_cancelled_archives() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cancelled_request_snapshot(uuid),public.finalize_cancelled_archive(uuid,jsonb,text,text),public.claim_cancelled_archives(),public.consume_cancelled_archive_token(text) TO service_role;
REVOKE ALL ON FUNCTION public.dispatch_cancelled_archives(),public.queue_weekly_cancelled_archives() FROM service_role;
-- Schedules are activated separately, after worker and admin archive access are deployed.
COMMIT;
