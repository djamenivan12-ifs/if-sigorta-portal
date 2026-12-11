BEGIN;
-- The operational gate stays false until the purchase and recovery protocol is installed.
ALTER TABLE public.if_auto_settings ADD COLUMN worker_ready boolean NOT NULL DEFAULT false;
CREATE TABLE public.if_auto_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES public.insurance_requests(id) ON DELETE CASCADE,
  agent_code text NOT NULL DEFAULT 'if_auto' REFERENCES public.if_auto_settings(agent_code),
  setting_revision bigint NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','reserved','released')),
  lease_token uuid,
  reserved_at timestamptz,
  released_at timestamptz,
  release_reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((state='reserved') = (lease_token IS NOT NULL))
);
CREATE INDEX if_auto_jobs_pending ON public.if_auto_jobs(created_at,id) WHERE state='queued';
ALTER TABLE public.if_auto_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.if_auto_jobs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.if_auto_jobs TO service_role;
CREATE POLICY if_auto_jobs_service ON public.if_auto_jobs TO service_role USING(true) WITH CHECK(true);

-- A human may still claim or start any unreserved dossier. Once reserved, block
-- all manual request mutations and deletion until an explicit safe release.
CREATE FUNCTION public.if_auto_guard_request() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=OLD.id AND state='reserved') THEN
    RAISE EXCEPTION 'Dossier réservé par IF AUTO. Reprise manuelle nécessaire.' USING ERRCODE='40001';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER if_auto_guard_request BEFORE UPDATE OR DELETE ON public.insurance_requests
  FOR EACH ROW EXECUTE FUNCTION public.if_auto_guard_request();

-- Both Smart Mail and the current dashboard ultimately change this status.
-- Preserve existing human assignments. No historical backlog is auto-enqueued.
CREATE FUNCTION public.if_auto_queue_on_payment() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cfg public.if_auto_settings%ROWTYPE;
BEGIN
  IF NEW.status='payment_confirmed' AND OLD.status IS DISTINCT FROM NEW.status
      AND NEW.assigned_agent_id IS NULL AND NEW.source IN ('direct','partner') THEN
    SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
    IF cfg.enabled AND cfg.worker_ready THEN
      INSERT INTO public.if_auto_jobs(request_id,setting_revision) VALUES(NEW.id,cfg.revision)
      ON CONFLICT(request_id) DO NOTHING;
    END IF;
  END IF;
  IF NEW.status IS DISTINCT FROM 'payment_confirmed' OR NEW.assigned_agent_id IS NOT NULL THEN
    UPDATE public.if_auto_jobs SET state='released',released_at=clock_timestamp(),release_reason='human_workflow'
      WHERE request_id=NEW.id AND state='queued';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER if_auto_queue_on_payment AFTER UPDATE OF status,assigned_agent_id ON public.insurance_requests
  FOR EACH ROW EXECUTE FUNCTION public.if_auto_queue_on_payment();

-- Lock order: dossier, settings, job. No network requests in a transaction.
-- Only a server-side worker may call this. A revision change invalidates old jobs.
CREATE FUNCTION public.reserve_if_auto_job(p_request_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE dossier public.insurance_requests%ROWTYPE; cfg public.if_auto_settings%ROWTYPE; job public.if_auto_jobs%ROWTYPE;
BEGIN
  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status<>'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.payments WHERE request_id=dossier.id AND status='confirmed') THEN RETURN NULL; END IF;
  UPDATE public.if_auto_jobs SET state='reserved',lease_token=gen_random_uuid(),reserved_at=clock_timestamp()
    WHERE request_id=dossier.id AND state='queued' AND setting_revision=cfg.revision RETURNING * INTO job;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('jobId',job.id,'requestId',job.request_id,'leaseToken',job.lease_token,'agentCode',job.agent_code);
END $$;

-- This phase cannot purchase anything. Future purchase states must not use
-- this pre-purchase release path. No lease timeout may silently release a job.
CREATE FUNCTION public.release_if_auto_reservation(p_request_id uuid,p_token uuid,p_reason text) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  IF p_token IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 250 THEN
    RAISE EXCEPTION 'Motif de reprise obligatoire.' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.if_auto_jobs SET state='released',lease_token=NULL,released_at=clock_timestamp(),release_reason=btrim(p_reason)
    WHERE request_id=p_request_id AND state='reserved' AND lease_token=p_token;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.if_auto_guard_request(),public.if_auto_queue_on_payment(),public.reserve_if_auto_job(uuid),public.release_if_auto_reservation(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_if_auto_job(uuid),public.release_if_auto_reservation(uuid,uuid,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
