-- STAGING ONLY: zgqbjbrsagsbliemytqo. Never run on production.
-- Three missing snapshot dependencies, matching production column/constraint catalog.
-- No dispatcher, scheduler, deletion path, storage upload or notification sender.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.if_auto_settings,public.if_auto_jobs,public.if_auto_purchase_intents,public.insurance_companies,public.insurance_requests,public.clients,public.cancelled_request_archives,public.cancelled_archive_queue IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready)<>1
 OR EXISTS(SELECT 1 FROM public.if_auto_settings WHERE enabled OR worker_ready)
 OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY')
 OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents)
 OR EXISTS(SELECT 1 FROM public.cancelled_request_archives) OR EXISTS(SELECT 1 FROM public.cancelled_archive_queue)
 OR to_regclass('public.request_notes') IS NOT NULL OR to_regclass('public.payment_reminders') IS NOT NULL
 OR to_regclass('public.partner_submission_operations') IS NOT NULL
 OR to_regprocedure('public.finalize_cancelled_archive(uuid,jsonb,text,text)') IS NOT NULL
 OR to_regprocedure('public.dispatch_cancelled_archives()') IS NOT NULL
 THEN RAISE EXCEPTION 'empty closed synthetic staging required'; END IF;
END $guard$;
CREATE TABLE public.request_notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES public.insurance_requests(id) ON DELETE CASCADE,
 user_id uuid REFERENCES auth.users(id), content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.payment_reminders (
 request_id uuid PRIMARY KEY REFERENCES public.insurance_requests(id) ON DELETE CASCADE,
 token uuid NOT NULL DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','sent','skipped','failed')),
 created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, provider_message_id text
);
CREATE TABLE public.partner_submission_operations (
 partner_id uuid NOT NULL REFERENCES public.partners(id), submission_id uuid NOT NULL, actor_id uuid NOT NULL,
 payload jsonb NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(partner_id,submission_id)
);
ALTER TABLE public.request_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_submission_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.request_notes,public.payment_reminders,public.partner_submission_operations FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.request_notes,public.payment_reminders,public.partner_submission_operations TO service_role;
-- Only a read-only preview; original archive manifest format is preserved.
CREATE FUNCTION public.if_auto_staging_archive_preview(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE r public.insurance_requests%ROWTYPE; result jsonb; items jsonb; table_name text;
BEGIN
 IF EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=p_id)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=p_id AND state='reserved') THEN
  RAISE EXCEPTION 'IF AUTO purchase evidence requires manual archive review' USING ERRCODE='PT409';
 END IF;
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
REVOKE ALL ON FUNCTION public.if_auto_staging_archive_preview(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_staging_archive_preview(uuid) TO service_role;
DO $verify$
DECLARE c uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); preview jsonb;
BEGIN
 BEGIN
  INSERT INTO public.clients(id,first_name,last_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES(c,'SYNTHETIC','ARCHIVE','TEST','2000-01-01','male','CM','+000','000000','TEST','1');
  INSERT INTO public.insurance_requests(id,client_id,request_code,passport_number,has_kimlik,insurance_start_date,insurance_duration_years,calculated_age,calculated_price,status,source,preferred_language)
  VALUES(req,c,'TEST-ARCHIVE-PREVIEW','TEST0001',false,'2027-01-01',1,26,1200,'payment_review','direct','fr');
  IF public.if_auto_staging_archive_preview(req) IS NOT NULL THEN RAISE EXCEPTION 'active dossier preview accepted'; END IF;
  UPDATE public.insurance_requests SET status='cancelled' WHERE id=req;
  INSERT INTO public.request_notes(request_id,content) VALUES(req,'SYNTHETIC NOTE');
  INSERT INTO public.payment_reminders(request_id,status) VALUES(req,'skipped');
  INSERT INTO public.partners(id,code,company_name,manager_name,email,whatsapp_country_code,whatsapp_number) VALUES(p,'TEST-ARCHIVE','SYNTHETIC PARTNER','TEST','archive-test@example.invalid','+000','000000');
  INSERT INTO public.partner_submission_operations(partner_id,submission_id,actor_id,payload,result)
  VALUES(p,gen_random_uuid(),gen_random_uuid(),'{}',jsonb_build_object('requestId',req));
  INSERT INTO public.cancelled_archive_queue(request_id) VALUES(req);
  preview:=public.if_auto_staging_archive_preview(req);
  IF preview IS NULL OR preview->>'version' IS DISTINCT FROM '1'
   OR preview->'request'->>'id' IS DISTINCT FROM req::text
   OR jsonb_array_length(preview->'request_notes') IS DISTINCT FROM 1
   OR jsonb_array_length(preview->'payment_reminders') IS DISTINCT FROM 1
   OR jsonb_array_length(preview->'partner_submission_operations') IS DISTINCT FROM 1
   OR jsonb_array_length(preview->'insurance_policies') IS DISTINCT FROM 0
   OR NOT EXISTS(SELECT 1 FROM public.cancelled_archive_queue WHERE request_id=req)
   OR NOT EXISTS(SELECT 1 FROM public.insurance_requests WHERE id=req)
   THEN RAISE EXCEPTION 'archive preview invariant failed'; END IF;
  IF public.if_auto_staging_archive_preview(req) IS DISTINCT FROM preview THEN RAISE EXCEPTION 'snapshot not deterministic'; END IF;
  RAISE EXCEPTION USING ERRCODE='PZ001',MESSAGE='synthetic archive preview rollback';
 EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients)
 OR EXISTS(SELECT 1 FROM public.request_notes) OR EXISTS(SELECT 1 FROM public.payment_reminders)
 OR EXISTS(SELECT 1 FROM public.partner_submission_operations) OR EXISTS(SELECT 1 FROM public.cancelled_archive_queue)
 OR EXISTS(SELECT 1 FROM public.partners WHERE id=p) THEN RAISE EXCEPTION 'synthetic archive preview data remains'; END IF;
END $verify$;
NOTIFY pgrst,'reload schema';
COMMIT;
