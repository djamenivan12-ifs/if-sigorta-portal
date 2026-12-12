-- Candidate for disposable PostgreSQL only. Production refund schema required.
BEGIN;
CREATE FUNCTION public.if_auto_payment_unrefunded(p_request uuid,p_price numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE pay record; n integer:=0; eligible boolean:=false;
BEGIN
 IF p_request IS NULL OR p_price IS NULL OR p_price<=0 THEN RETURN false; END IF;
 -- Serialize with production refund RPC (payment row FOR UPDATE). NOWAIT
 -- avoids inverted waiting against refund paths that already hold payment.
 FOR pay IN SELECT id,status,expected_amount FROM public.payments
  WHERE request_id=p_request ORDER BY id FOR UPDATE NOWAIT LOOP
  IF pay.status='confirmed' THEN n:=n+1; eligible:=pay.expected_amount IS NOT DISTINCT FROM p_price; END IF;
 END LOOP;
 IF n<>1 OR NOT eligible THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT 1 FROM public.client_refunds f WHERE f.voided_at IS NULL
  AND (f.request_id=p_request OR EXISTS(SELECT 1 FROM public.payments p WHERE p.id=f.payment_id AND p.request_id=p_request)));
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'Payment reconciliation pending' USING ERRCODE='PT409';
END $$;
CREATE OR REPLACE FUNCTION public.reserve_if_auto_job(p_request_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE dossier public.insurance_requests%ROWTYPE; cfg public.if_auto_settings%ROWTYPE; job public.if_auto_jobs%ROWTYPE;
BEGIN
  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status<>'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready THEN RETURN NULL; END IF;
  IF NOT public.if_auto_payment_unrefunded(dossier.id,dossier.calculated_price) THEN
    UPDATE public.if_auto_jobs SET state='released',released_at=clock_timestamp(),release_reason='payment_not_eligible'
      WHERE request_id=dossier.id AND state='queued';
    RETURN NULL;
  END IF;
  UPDATE public.if_auto_jobs SET state='reserved',lease_token=gen_random_uuid(),reserved_at=clock_timestamp()
    WHERE request_id=dossier.id AND state='queued' AND setting_revision=cfg.revision RETURNING * INTO job;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('jobId',job.id,'requestId',job.request_id,'leaseToken',job.lease_token,'agentCode',job.agent_code);
END $$;
CREATE FUNCTION public.guard_if_auto_intent_unrefunded()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE price numeric;
BEGIN
 SELECT calculated_price INTO price FROM public.insurance_requests WHERE id=NEW.request_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR NOT public.if_auto_payment_unrefunded(NEW.request_id,price) THEN
  RAISE EXCEPTION 'Payment not eligible for IF AUTO' USING ERRCODE='PT409';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_intent_unrefunded BEFORE INSERT ON public.if_auto_purchase_intents FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_intent_unrefunded();
CREATE FUNCTION public.guard_refund_during_if_auto()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 -- Preserve ordinary refund behavior for unreserved and completed dossiers.
 -- Reject inconsistent refund linkage before inspecting the automation state.
 PERFORM 1 FROM public.insurance_requests WHERE id=NEW.request_id FOR UPDATE NOWAIT;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.payments WHERE id=NEW.payment_id AND request_id=NEW.request_id) THEN
  RAISE EXCEPTION 'Refund dossier mismatch' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=NEW.request_id AND state='reserved')
 OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=NEW.request_id AND posted_at IS NULL) THEN
  RAISE EXCEPTION 'IF AUTO reservation: resolve before refund' USING ERRCODE='PT409';
 END IF;
 UPDATE public.if_auto_jobs SET state='released',released_at=clock_timestamp(),release_reason='client_refund'
  WHERE request_id=NEW.request_id AND state='queued';
 RETURN NEW;
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'IF AUTO reconciliation pending' USING ERRCODE='PT409';
END $$;
CREATE TRIGGER if_auto_guard_refund BEFORE INSERT ON public.client_refunds FOR EACH ROW EXECUTE FUNCTION public.guard_refund_during_if_auto();
REVOKE ALL ON FUNCTION public.if_auto_payment_unrefunded(uuid,numeric),public.guard_if_auto_intent_unrefunded(),public.guard_refund_during_if_auto() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_payment_unrefunded(uuid,numeric),public.guard_if_auto_intent_unrefunded(),public.guard_refund_during_if_auto() TO service_role;
COMMIT;
