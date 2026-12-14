BEGIN;

-- Claim exactly one queued staging job. This is a reservation only: it never
-- purchases, uploads or finalizes. An ambiguous response must not be retried.
CREATE FUNCTION public.claim_if_auto_next_job()
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cfg public.if_auto_settings%ROWTYPE;
  candidate record;
  reservation jsonb;
  v_job_id uuid;
  v_lease_token uuid;
BEGIN
  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto';
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready THEN
    RETURN jsonb_build_object('status','idle','reason','gate_closed','revision',coalesce(cfg.revision,0));
  END IF;

  SELECT j.request_id,j.setting_revision INTO candidate
    FROM public.if_auto_jobs j
    JOIN public.insurance_requests r ON r.id=j.request_id
    WHERE j.agent_code='if_auto' AND j.state='queued' AND j.setting_revision=cfg.revision
      AND r.status='payment_confirmed' AND r.assigned_agent_id IS NULL
      AND r.insurance_company_id IS NULL
    ORDER BY j.created_at,j.id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status','idle','reason','queue_empty','revision',cfg.revision);
  END IF;

  reservation:=public.reserve_if_auto_job(candidate.request_id);
  IF reservation IS NULL THEN
    RETURN jsonb_build_object('status','idle','reason','candidate_unavailable','revision',cfg.revision);
  END IF;
  v_job_id:=(reservation->>'jobId')::uuid;
  v_lease_token:=(reservation->>'leaseToken')::uuid;

  IF NOT public.if_auto_dossier_reservation_current(v_job_id,candidate.request_id,v_lease_token,cfg.revision) THEN
    PERFORM public.release_if_auto_reservation(candidate.request_id,v_lease_token,'dossier_gate_changed');
    RETURN jsonb_build_object('status','blocked','reason','dossier_gate_changed','revision',cfg.revision);
  END IF;
  RETURN reservation || jsonb_build_object('status','reserved','revision',cfg.revision);
END $$;

REVOKE ALL ON FUNCTION public.claim_if_auto_next_job() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_if_auto_next_job() TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
