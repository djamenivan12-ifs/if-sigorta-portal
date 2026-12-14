BEGIN;

-- Keep a single lock order for every grant operation: dossier, settings,
-- reserved job, confirmed payment, then grant. This avoids inversion with queue
-- reservation and the existing payment/refund workflows.
CREATE OR REPLACE FUNCTION public.if_auto_dossier_reservation_current(
  p_job_id uuid, p_request_id uuid, p_lease_token uuid, p_revision bigint
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE dossier public.insurance_requests%ROWTYPE;
  cfg public.if_auto_settings%ROWTYPE;
  job public.if_auto_jobs%ROWTYPE;
  pay record;
  v_payment_id uuid;
  payment_amount numeric;
  payment_count integer := 0;
BEGIN
  IF p_job_id IS NULL OR p_request_id IS NULL OR p_lease_token IS NULL OR p_revision IS NULL OR p_revision < 0 THEN
    RETURN false;
  END IF;
  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status<>'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL
    OR dossier.insurance_company_id IS NOT NULL OR dossier.source NOT IN ('direct','partner')
  THEN RETURN false; END IF;

  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready OR cfg.revision<>p_revision THEN RETURN false; END IF;

  SELECT * INTO job FROM public.if_auto_jobs WHERE id=p_job_id AND request_id=dossier.id
    AND agent_code='if_auto' AND state='reserved' AND lease_token=p_lease_token AND setting_revision=p_revision
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  FOR pay IN SELECT id,expected_amount FROM public.payments
    WHERE request_id=dossier.id AND status='confirmed' ORDER BY id FOR UPDATE
  LOOP
    payment_count:=payment_count+1;
    v_payment_id:=pay.id;
    payment_amount:=pay.expected_amount;
  END LOOP;
  IF payment_count<>1 OR payment_amount IS DISTINCT FROM dossier.calculated_price THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM public.client_refunds f WHERE f.voided_at IS NULL
    AND (f.request_id=dossier.id OR f.payment_id=v_payment_id))
    OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents i WHERE i.request_id=dossier.id)
  THEN RETURN false; END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.issue_if_auto_dossier_grant(
  p_nonce uuid, p_job_id uuid, p_request_id uuid, p_lease_token uuid,
  p_revision bigint, p_issued_at timestamptz, p_expires_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE dossier public.insurance_requests%ROWTYPE;
  cfg public.if_auto_settings%ROWTYPE;
  job public.if_auto_jobs%ROWTYPE;
  pay record;
  v_payment_id uuid;
  payment_amount numeric;
  payment_count integer := 0;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF p_nonce IS NULL OR p_job_id IS NULL OR p_request_id IS NULL OR p_lease_token IS NULL
    OR p_revision IS NULL OR p_revision < 0 OR p_issued_at IS NULL OR p_expires_at IS NULL
    OR p_issued_at < stamp - interval '10 seconds' OR p_issued_at > stamp + interval '2 seconds'
    OR p_expires_at <= stamp OR p_expires_at <= p_issued_at
    OR p_expires_at > p_issued_at + interval '60 seconds'
  THEN RAISE EXCEPTION 'Autorisation invalide.' USING ERRCODE='22023'; END IF;

  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status<>'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL
    OR dossier.insurance_company_id IS NOT NULL OR dossier.source NOT IN ('direct','partner')
  THEN RETURN false; END IF;

  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready OR cfg.revision<>p_revision THEN RETURN false; END IF;

  SELECT * INTO job FROM public.if_auto_jobs WHERE id=p_job_id AND request_id=dossier.id
    AND agent_code='if_auto' AND state='reserved' AND lease_token=p_lease_token AND setting_revision=p_revision
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  FOR pay IN SELECT id,expected_amount FROM public.payments
    WHERE request_id=dossier.id AND status='confirmed' ORDER BY id FOR UPDATE
  LOOP
    payment_count:=payment_count+1;
    v_payment_id:=pay.id;
    payment_amount:=pay.expected_amount;
  END LOOP;
  IF payment_count<>1 OR payment_amount IS DISTINCT FROM dossier.calculated_price THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM public.client_refunds f WHERE f.voided_at IS NULL
    AND (f.request_id=dossier.id OR f.payment_id=v_payment_id))
    OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents i WHERE i.request_id=dossier.id)
  THEN RETURN false; END IF;

  IF EXISTS(SELECT 1 FROM public.if_auto_dossier_grants g
    WHERE g.job_id=job.id AND g.lease_token=p_lease_token AND g.status='consumed')
  THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM public.if_auto_dossier_grants g
    WHERE g.job_id=job.id AND g.lease_token=p_lease_token AND g.status='issued' AND g.expires_at>stamp)
  THEN RETURN false; END IF;
  UPDATE public.if_auto_dossier_grants SET status='expired'
    WHERE job_id=job.id AND lease_token=p_lease_token AND status='issued' AND expires_at<=stamp;
  INSERT INTO public.if_auto_dossier_grants(nonce,job_id,request_id,lease_token,setting_revision,issued_at,expires_at,status)
    VALUES(p_nonce,job.id,dossier.id,p_lease_token,p_revision,p_issued_at,p_expires_at,'issued')
    ON CONFLICT(nonce) DO NOTHING;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.consume_if_auto_dossier_grant(
  p_nonce uuid, p_job_id uuid, p_request_id uuid, p_lease_token uuid,
  p_revision bigint, p_issued_at timestamptz, p_expires_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE dossier public.insurance_requests%ROWTYPE;
  cfg public.if_auto_settings%ROWTYPE;
  job public.if_auto_jobs%ROWTYPE;
  pay record;
  v_payment_id uuid;
  payment_amount numeric;
  payment_count integer := 0;
  grant_row public.if_auto_dossier_grants%ROWTYPE;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF p_nonce IS NULL OR p_job_id IS NULL OR p_request_id IS NULL OR p_lease_token IS NULL
    OR p_revision IS NULL OR p_revision<0 OR p_issued_at IS NULL OR p_expires_at IS NULL
    OR p_issued_at>stamp OR p_issued_at<stamp-interval '60 seconds'
    OR p_expires_at<=stamp OR p_expires_at<=p_issued_at
    OR p_expires_at>p_issued_at+interval '60 seconds'
  THEN RETURN false; END IF;

  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status<>'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL
    OR dossier.insurance_company_id IS NOT NULL OR dossier.source NOT IN ('direct','partner')
  THEN RETURN false; END IF;

  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready OR cfg.revision<>p_revision THEN RETURN false; END IF;

  SELECT * INTO job FROM public.if_auto_jobs WHERE id=p_job_id AND request_id=dossier.id
    AND agent_code='if_auto' AND state='reserved' AND lease_token=p_lease_token AND setting_revision=p_revision
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  FOR pay IN SELECT id,expected_amount FROM public.payments
    WHERE request_id=dossier.id AND status='confirmed' ORDER BY id FOR UPDATE
  LOOP
    payment_count:=payment_count+1;
    v_payment_id:=pay.id;
    payment_amount:=pay.expected_amount;
  END LOOP;
  IF payment_count<>1 OR payment_amount IS DISTINCT FROM dossier.calculated_price THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM public.client_refunds f WHERE f.voided_at IS NULL
    AND (f.request_id=dossier.id OR f.payment_id=v_payment_id))
    OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents i WHERE i.request_id=dossier.id)
  THEN RETURN false; END IF;

  SELECT * INTO grant_row FROM public.if_auto_dossier_grants
    WHERE nonce=p_nonce AND job_id=job.id AND request_id=dossier.id
      AND lease_token=p_lease_token AND setting_revision=p_revision
      AND issued_at=p_issued_at AND expires_at=p_expires_at
      AND status='issued' AND expires_at>stamp
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.if_auto_dossier_grants SET status='consumed',consumed_at=stamp
    WHERE nonce=p_nonce AND status='issued' AND consumed_at IS NULL;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.if_auto_dossier_reservation_current(uuid,uuid,uuid,bigint),
  public.issue_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz),
  public.consume_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_dossier_reservation_current(uuid,uuid,uuid,bigint),
  public.issue_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz),
  public.consume_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz)
  TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
