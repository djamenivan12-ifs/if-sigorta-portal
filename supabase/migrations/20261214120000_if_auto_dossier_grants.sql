BEGIN;

CREATE TABLE public.if_auto_dossier_grants (
  nonce uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES public.if_auto_jobs(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL REFERENCES public.insurance_requests(id) ON DELETE RESTRICT,
  lease_token uuid NOT NULL,
  setting_revision bigint NOT NULL CHECK (setting_revision >= 0),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','consumed','expired','revoked')),
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (expires_at > issued_at),
  CHECK (expires_at <= issued_at + interval '60 seconds'),
  CHECK ((status = 'consumed') = (consumed_at IS NOT NULL))
);
CREATE INDEX if_auto_dossier_grants_reservation
  ON public.if_auto_dossier_grants(job_id, lease_token, created_at DESC);
ALTER TABLE public.if_auto_dossier_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.if_auto_dossier_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.if_auto_dossier_grants TO service_role;
CREATE POLICY if_auto_dossier_grants_service
  ON public.if_auto_dossier_grants FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Grant issuance is server-only and binds the nonce to one live, unpaid-for
-- reservation. An expired, unused grant may be replaced; a consumed one may not.
CREATE FUNCTION public.issue_if_auto_dossier_grant(
  p_nonce uuid, p_job_id uuid, p_request_id uuid, p_lease_token uuid,
  p_revision bigint, p_issued_at timestamptz, p_expires_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cfg public.if_auto_settings%ROWTYPE;
  dossier public.insurance_requests%ROWTYPE;
  job public.if_auto_jobs%ROWTYPE;
  payment_id uuid;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF p_nonce IS NULL OR p_job_id IS NULL OR p_request_id IS NULL OR p_lease_token IS NULL
    OR p_revision IS NULL OR p_revision < 0 OR p_issued_at IS NULL OR p_expires_at IS NULL
    OR p_issued_at < stamp - interval '10 seconds' OR p_issued_at > stamp + interval '2 seconds'
    OR p_expires_at <= stamp OR p_expires_at <= p_issued_at
    OR p_expires_at > p_issued_at + interval '60 seconds'
  THEN RAISE EXCEPTION 'Autorisation invalide.' USING ERRCODE='22023'; END IF;

  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready OR cfg.revision <> p_revision THEN RETURN false; END IF;

  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status <> 'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL
    OR dossier.insurance_company_id IS NOT NULL OR dossier.source NOT IN ('direct','partner')
  THEN RETURN false; END IF;

  SELECT p.id INTO payment_id FROM public.payments p
    WHERE p.request_id=dossier.id AND p.status='confirmed' AND p.expected_amount=dossier.calculated_price
    ORDER BY p.created_at DESC, p.id DESC LIMIT 1 FOR UPDATE;
  IF payment_id IS NULL OR EXISTS (
    SELECT 1 FROM public.client_refunds f WHERE f.request_id=dossier.id AND f.voided_at IS NULL
  ) OR EXISTS (
    SELECT 1 FROM public.if_auto_purchase_intents i WHERE i.request_id=dossier.id
  ) THEN RETURN false; END IF;

  SELECT * INTO job FROM public.if_auto_jobs
    WHERE id=p_job_id AND request_id=dossier.id AND agent_code='if_auto'
      AND state='reserved' AND lease_token=p_lease_token AND setting_revision=p_revision
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF EXISTS (SELECT 1 FROM public.if_auto_dossier_grants g
    WHERE g.job_id=job.id AND g.lease_token=p_lease_token AND g.status='consumed')
  THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.if_auto_dossier_grants g
    WHERE g.job_id=job.id AND g.lease_token=p_lease_token
      AND g.status='issued' AND g.expires_at > stamp)
  THEN RETURN false; END IF;

  UPDATE public.if_auto_dossier_grants SET status='expired'
    WHERE job_id=job.id AND lease_token=p_lease_token AND status='issued' AND expires_at <= stamp;

  INSERT INTO public.if_auto_dossier_grants(
    nonce,job_id,request_id,lease_token,setting_revision,issued_at,expires_at,status
  ) VALUES (p_nonce,job.id,dossier.id,p_lease_token,p_revision,p_issued_at,p_expires_at,'issued')
  ON CONFLICT (nonce) DO NOTHING;
  RETURN FOUND;
END $$;

-- Redeeming consumes the nonce atomically only if the same reservation, gate,
-- payment and refund state still hold. The caller rechecks the reservation
-- again immediately before returning the dossier payload.
CREATE FUNCTION public.consume_if_auto_dossier_grant(
  p_nonce uuid, p_job_id uuid, p_request_id uuid, p_lease_token uuid,
  p_revision bigint, p_issued_at timestamptz, p_expires_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cfg public.if_auto_settings%ROWTYPE;
  dossier public.insurance_requests%ROWTYPE;
  job public.if_auto_jobs%ROWTYPE;
  payment_id uuid;
  grant_row public.if_auto_dossier_grants%ROWTYPE;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF p_nonce IS NULL OR p_job_id IS NULL OR p_request_id IS NULL OR p_lease_token IS NULL
    OR p_revision IS NULL OR p_revision < 0 OR p_issued_at IS NULL OR p_expires_at IS NULL
    OR p_issued_at > stamp OR p_issued_at < stamp - interval '60 seconds'
    OR p_expires_at <= stamp OR p_expires_at <= p_issued_at
    OR p_expires_at > p_issued_at + interval '60 seconds'
  THEN RETURN false; END IF;

  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready OR cfg.revision <> p_revision THEN RETURN false; END IF;

  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status <> 'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL
    OR dossier.insurance_company_id IS NOT NULL OR dossier.source NOT IN ('direct','partner')
  THEN RETURN false; END IF;

  SELECT p.id INTO payment_id FROM public.payments p
    WHERE p.request_id=dossier.id AND p.status='confirmed' AND p.expected_amount=dossier.calculated_price
    ORDER BY p.created_at DESC, p.id DESC LIMIT 1 FOR UPDATE;
  IF payment_id IS NULL OR EXISTS (
    SELECT 1 FROM public.client_refunds f WHERE f.request_id=dossier.id AND f.voided_at IS NULL
  ) OR EXISTS (
    SELECT 1 FROM public.if_auto_purchase_intents i WHERE i.request_id=dossier.id
  ) THEN RETURN false; END IF;

  SELECT * INTO job FROM public.if_auto_jobs
    WHERE id=p_job_id AND request_id=dossier.id AND agent_code='if_auto'
      AND state='reserved' AND lease_token=p_lease_token AND setting_revision=p_revision
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT * INTO grant_row FROM public.if_auto_dossier_grants
    WHERE nonce=p_nonce AND job_id=job.id AND request_id=dossier.id
      AND lease_token=p_lease_token AND setting_revision=p_revision
      AND issued_at=p_issued_at AND expires_at=p_expires_at
      AND status='issued' AND expires_at > stamp
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.if_auto_dossier_grants SET status='consumed',consumed_at=stamp
    WHERE nonce=p_nonce AND status='issued' AND consumed_at IS NULL;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.issue_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz),
  public.consume_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz),
  public.consume_if_auto_dossier_grant(uuid,uuid,uuid,uuid,bigint,timestamptz,timestamptz)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
