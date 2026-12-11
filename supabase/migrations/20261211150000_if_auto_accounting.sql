BEGIN;
-- One durable purchase intent per dossier; a failed network call is NOT a retry permit.
CREATE TABLE public.if_auto_purchase_intents (
  job_id uuid PRIMARY KEY REFERENCES public.if_auto_jobs(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL UNIQUE REFERENCES public.insurance_requests(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES public.insurance_companies(id),
  rate_id uuid NOT NULL REFERENCES public.insurance_cost_rates(id),
  product text NOT NULL CHECK(length(btrim(product)) BETWEEN 1 AND 150),
  quoted_cost numeric(12,2) NOT NULL CHECK(quoted_cost>0),
  observed_credit numeric(12,2) NOT NULL CHECK(observed_credit>=quoted_cost),
  purchase_cap numeric(12,2) NOT NULL CHECK(purchase_cap>=quoted_cost),
  quote_observed_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'uncertain' CHECK(state IN ('uncertain','verified')),
  confirmed_cost numeric(12,2),
  provider_reference text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  verified_at timestamptz,
  CHECK ((state='verified') = (confirmed_cost IS NOT NULL AND provider_reference IS NOT NULL AND verified_at IS NOT NULL)),
  CHECK (confirmed_cost IS NULL OR confirmed_cost=quoted_cost)
);
ALTER TABLE public.if_auto_purchase_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.if_auto_purchase_intents FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.if_auto_purchase_intents TO service_role;
CREATE POLICY if_auto_purchase_service ON public.if_auto_purchase_intents TO service_role USING(true) WITH CHECK(true);
-- Until the next phase can reconcile safely, one ambiguous purchase blocks new purchases.
CREATE UNIQUE INDEX if_auto_one_uncertain_purchase ON public.if_auto_purchase_intents(company_id) WHERE state='uncertain';

CREATE OR REPLACE FUNCTION public.release_if_auto_reservation(p_request_id uuid,p_token uuid,p_reason text) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  IF p_token IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 250 THEN
    RAISE EXCEPTION 'Motif de reprise obligatoire.' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.if_auto_jobs SET state='released',lease_token=NULL,released_at=clock_timestamp(),release_reason=btrim(p_reason)
    WHERE request_id=p_request_id AND state='reserved' AND lease_token=p_token
      AND NOT EXISTS(SELECT 1 FROM public.if_auto_purchase_intents i WHERE i.request_id=p_request_id);
  RETURN FOUND;
END $$;

-- Records a durable financial reservation, not a provider purchase.
-- No external network calls. No automatic retries. All amounts are TRY.
CREATE FUNCTION public.prepare_if_auto_purchase(
  p_request_id uuid,p_token uuid,p_product text,p_cost numeric,p_credit numeric,p_cap numeric,p_observed_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE dossier public.insurance_requests%ROWTYPE; cfg public.if_auto_settings%ROWTYPE;
  job public.if_auto_jobs%ROWTYPE; company public.insurance_companies%ROWTYPE; rate public.insurance_cost_rates%ROWTYPE;
  available numeric; today date; stamp timestamptz:=clock_timestamp();
BEGIN
  IF p_token IS NULL OR length(btrim(coalesce(p_product,''))) NOT BETWEEN 1 AND 150 OR
    p_cost IS NULL OR p_credit IS NULL OR p_cap IS NULL OR
    p_cost NOT BETWEEN 0.01 AND 9999999999.99 OR p_credit NOT BETWEEN p_cost AND 9999999999.99 OR
    p_cap NOT BETWEEN p_cost AND 9999999999.99 OR
    p_cost<>round(p_cost,2) OR p_credit<>round(p_credit,2) OR p_cap<>round(p_cap,2) OR
    p_observed_at IS NULL OR p_observed_at<stamp-interval '2 minutes' OR p_observed_at>stamp
  THEN RAISE EXCEPTION 'Devis, crédit ou plafond invalide.' USING ERRCODE='22023'; END IF;
  SELECT * INTO dossier FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR dossier.status<>'payment_confirmed' OR dossier.assigned_agent_id IS NOT NULL OR dossier.insurance_company_id IS NOT NULL THEN
    RAISE EXCEPTION 'Dossier non admissible.' USING ERRCODE='40001'; END IF;
  SELECT * INTO cfg FROM public.if_auto_settings WHERE agent_code='if_auto' FOR SHARE;
  IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.worker_ready THEN RAISE EXCEPTION 'IF AUTO non autorisé.' USING ERRCODE='42501'; END IF;
  SELECT * INTO job FROM public.if_auto_jobs WHERE request_id=p_request_id AND state='reserved' AND lease_token=p_token FOR UPDATE;
  IF NOT FOUND OR job.setting_revision<>cfg.revision THEN RAISE EXCEPTION 'Réservation périmée.' USING ERRCODE='40001'; END IF;
  IF EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=p_request_id) THEN
    RAISE EXCEPTION 'Achat déjà préparé : rapprochement obligatoire.' USING ERRCODE='40001'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.payments WHERE request_id=p_request_id AND status='confirmed' AND expected_amount=dossier.calculated_price) THEN
    RAISE EXCEPTION 'Paiement non confirmé.' USING ERRCODE='40001'; END IF;
  IF p_cost>dossier.calculated_price THEN RAISE EXCEPTION 'Coût supérieur au montant client.' USING ERRCODE='22023'; END IF;
  SELECT * INTO company FROM public.insurance_companies WHERE business_code='skyline' AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Skyline indisponible.' USING ERRCODE='40001'; END IF;
  today:=(stamp AT TIME ZONE 'Europe/Istanbul')::date;
  SELECT * INTO rate FROM public.insurance_cost_rates WHERE insurance_company_id=company.id AND is_active
    AND duration_years=dossier.insurance_duration_years AND dossier.calculated_age BETWEEN min_age AND max_age
    AND effective_from<=today ORDER BY effective_from DESC,created_at DESC LIMIT 1;
  IF NOT FOUND OR rate.real_cost IS DISTINCT FROM p_cost THEN
    RAISE EXCEPTION 'Écart tarifaire Skyline : validation manuelle nécessaire.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE company_id=company.id AND state='uncertain') THEN
    RAISE EXCEPTION 'Rapprochement Skyline en attente.' USING ERRCODE='40001'; END IF;
  IF EXISTS(SELECT 1 FROM public.insurance_requests WHERE insurance_company_id=company.id AND status IN ('policy_available','policy_preparation')
    AND (actual_insurance_cost IS NULL OR actual_insurance_cost<0 OR insurance_company_selected_at IS NULL)) THEN
    RAISE EXCEPTION 'Engagements comptables inconnus.' USING ERRCODE='40001'; END IF;
  SELECT coalesce(sum(amount),0) INTO available FROM public.insurance_company_deposits WHERE insurance_company_id=company.id AND deposit_date<=today;
  available:=available-coalesce((SELECT sum(amount) FROM public.insurance_company_withdrawals WHERE insurance_company_id=company.id AND cancelled_at IS NULL),0)
    -coalesce((SELECT sum(actual_insurance_cost) FROM public.insurance_requests WHERE insurance_company_id=company.id AND status IN ('policy_available','policy_preparation')),0)
    -coalesce((SELECT sum(quoted_cost) FROM public.if_auto_purchase_intents WHERE company_id=company.id),0);
  -- Until the verified intent is posted in phase 7, all intents remain reserved in this calculation.
  IF p_cost>available THEN RAISE EXCEPTION 'Crédit comptable insuffisant.' USING ERRCODE='22023'; END IF;
  INSERT INTO public.if_auto_purchase_intents(job_id,request_id,company_id,rate_id,product,quoted_cost,observed_credit,purchase_cap,quote_observed_at)
    VALUES(job.id,dossier.id,company.id,rate.id,btrim(p_product),p_cost,p_credit,p_cap,p_observed_at);
  RETURN jsonb_build_object('jobId',job.id,'requestId',dossier.id,'companyCode','skyline','quotedCost',p_cost,'state','uncertain');
END $$;

-- Evidence is supplied by the future authorized reconciliation service, never by a browser client.
-- A mismatch leaves the original intent untouched and the dossier locked.
CREATE FUNCTION public.verify_if_auto_purchase(p_request_id uuid,p_token uuid,p_cost numeric,p_reference text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE intent public.if_auto_purchase_intents%ROWTYPE;
BEGIN
  IF p_token IS NULL OR p_cost IS NULL OR length(btrim(coalesce(p_reference,''))) NOT BETWEEN 1 AND 150 THEN
    RAISE EXCEPTION 'Preuve de débit invalide.' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.if_auto_jobs WHERE request_id=p_request_id AND state='reserved' AND lease_token=p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO intent FROM public.if_auto_purchase_intents WHERE request_id=p_request_id FOR UPDATE;
  IF NOT FOUND OR intent.quoted_cost IS DISTINCT FROM p_cost THEN RETURN false; END IF;
  IF intent.state='verified' THEN RETURN intent.provider_reference=btrim(p_reference); END IF;
  UPDATE public.if_auto_purchase_intents SET state='verified',confirmed_cost=p_cost,provider_reference=btrim(p_reference),verified_at=clock_timestamp()
    WHERE job_id=intent.job_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.prepare_if_auto_purchase(uuid,uuid,text,numeric,numeric,numeric,timestamptz),public.verify_if_auto_purchase(uuid,uuid,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_if_auto_purchase(uuid,uuid,text,numeric,numeric,numeric,timestamptz),public.verify_if_auto_purchase(uuid,uuid,numeric,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
