BEGIN;
ALTER TABLE public.if_auto_jobs DROP CONSTRAINT if_auto_jobs_state_check;
ALTER TABLE public.if_auto_jobs ADD CONSTRAINT if_auto_jobs_state_check CHECK(state IN ('queued','reserved','released','completed'));
ALTER TABLE public.if_auto_jobs ADD COLUMN completed_at timestamptz, ADD COLUMN completion_token uuid,
 ADD COLUMN completion_payload jsonb, ADD COLUMN completion_result jsonb;
ALTER TABLE public.if_auto_purchase_intents ADD COLUMN posted_at timestamptz;
CREATE OR REPLACE FUNCTION public.prepare_if_auto_purchase(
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
  IF dossier.has_kimlik AND (dossier.kimlik_expiration_date IS NULL OR dossier.kimlik_expiration_date<today OR (dossier.insurance_start_date IS NOT NULL AND dossier.insurance_start_date IS DISTINCT FROM dossier.kimlik_expiration_date)) THEN
    RAISE EXCEPTION 'Date expiration Kimlik : vérification manuelle nécessaire.' USING ERRCODE='22023'; END IF;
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
    -coalesce((SELECT sum(quoted_cost) FROM public.if_auto_purchase_intents WHERE company_id=company.id AND posted_at IS NULL),0);
  -- Until the verified intent is posted in phase 7, all intents remain reserved in this calculation.
  IF p_cost>available THEN RAISE EXCEPTION 'Crédit comptable insuffisant.' USING ERRCODE='22023'; END IF;
  INSERT INTO public.if_auto_purchase_intents(job_id,request_id,company_id,rate_id,product,quoted_cost,observed_credit,purchase_cap,quote_observed_at)
    VALUES(job.id,dossier.id,company.id,rate.id,btrim(p_product),p_cost,p_credit,p_cap,p_observed_at);
  RETURN jsonb_build_object('jobId',job.id,'requestId',dossier.id,'companyCode','skyline','quotedCost',p_cost,'state','uncertain');
END $$;


-- Reuse existing policy adoption in one transaction. The temporary change of job state
-- is invisible outside the transaction and rolls back on any document or ledger failure.
CREATE FUNCTION public.complete_if_auto_job(p_request_id uuid,p_token uuid,p_actor uuid,p_start date,p_end date,p_policies jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE r public.insurance_requests%ROWTYPE; j public.if_auto_jobs%ROWTYPE; i public.if_auto_purchase_intents%ROWTYPE;
 item jsonb; yr integer; result jsonb; payload jsonb; stamp timestamptz:=clock_timestamp();
BEGIN
 IF p_token IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND raw_app_meta_data->>'role'='agent'
   AND raw_app_meta_data->>'automation_agent'='if_auto') THEN RAISE EXCEPTION 'Identité technique requise.' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Dossier absent.' USING ERRCODE='P0002'; END IF;
 SELECT * INTO j FROM public.if_auto_jobs WHERE request_id=r.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Réservation absente.' USING ERRCODE='40001'; END IF;
 payload:=jsonb_build_object('actor',p_actor,'start',p_start,'end',p_end,'policies',p_policies);
 IF j.state='completed' THEN
  IF j.completion_token=p_token AND j.completion_payload=payload THEN RETURN j.completion_result; END IF;
  RAISE EXCEPTION 'Finalisation déjà enregistrée.' USING ERRCODE='40001';
 END IF;
 IF j.state<>'reserved' OR j.lease_token IS DISTINCT FROM p_token OR r.status<>'payment_confirmed'
   OR r.assigned_agent_id IS NOT NULL OR r.insurance_company_id IS NOT NULL THEN RAISE EXCEPTION 'Dossier non admissible.' USING ERRCODE='40001'; END IF;
 SELECT * INTO i FROM public.if_auto_purchase_intents WHERE job_id=j.id FOR UPDATE;
 IF NOT FOUND OR i.state<>'verified' OR i.posted_at IS NOT NULL THEN RAISE EXCEPTION 'Débit non rapproché.' USING ERRCODE='40001'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR (CASE WHEN r.has_kimlik THEN r.kimlik_expiration_date ELSE r.insurance_start_date END) IS DISTINCT FROM p_start
   OR p_end IS DISTINCT FROM (p_start+make_interval(years=>r.insurance_duration_years))::date
   OR jsonb_typeof(p_policies) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Période ou documents invalides.' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_policies)<>r.insurance_duration_years OR
   (SELECT count(DISTINCT v->>'policyYear') FROM jsonb_array_elements(p_policies) v)<>r.insurance_duration_years
 THEN RAISE EXCEPTION 'Toutes les polices sont requises.' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.insurance_policies WHERE request_id=r.id) THEN RAISE EXCEPTION 'Polices existantes : vérification manuelle.' USING ERRCODE='40001'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_policies) LOOP
  yr:=(item->>'policyYear')::integer;
  IF yr IS NULL OR yr NOT BETWEEN 1 AND r.insurance_duration_years OR NOT EXISTS(
   SELECT 1 FROM public.document_preparations d WHERE d.storage_path=item->>'finalPath' AND d.source_path=item->>'pendingPath'
   AND d.request_id=r.id AND d.state='prepared' AND d.expires_at>stamp)
  THEN RAISE EXCEPTION 'Document non préparé.' USING ERRCODE='22023'; END IF;
 END LOOP;
 PERFORM 1 FROM public.insurance_companies WHERE id=i.company_id AND business_code='skyline' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Partenaire invalide.' USING ERRCODE='40001'; END IF;
 UPDATE public.if_auto_jobs SET state='completed',lease_token=NULL,completion_token=p_token,completed_at=stamp,completion_payload=payload WHERE id=j.id;
 UPDATE public.insurance_requests SET assigned_agent_id=p_actor,assigned_at=stamp,
  insurance_company_id=i.company_id,insurance_cost_rate_id=i.rate_id,actual_insurance_cost=i.confirmed_cost,
  insurance_company_selected_at=i.verified_at,insurance_company_selected_by=p_actor,status='policy_preparation',updated_at=stamp WHERE id=r.id;
 SELECT updated_at INTO r.updated_at FROM public.insurance_requests WHERE id=r.id;
 result:=public.adopt_insurance_policies(r.id,p_actor,r.updated_at,p_start,p_end,p_policies,'if-auto:'||j.id::text);
 IF result->>'status' IS DISTINCT FROM 'policy_available' OR result->>'completed' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Finalisation incomplète.' USING ERRCODE='40001'; END IF;
 UPDATE public.if_auto_purchase_intents SET posted_at=stamp WHERE job_id=j.id;
 INSERT INTO public.notification_outbox(event_key,request_id,template,payload)
 VALUES(r.id::text||':if_auto_completed',r.id,'if_auto_completed',jsonb_build_object('requestCode',r.request_code,'product',i.product,
  'duration',r.insurance_duration_years,'amount',r.calculated_price,'cost',i.confirmed_cost,'margin',r.calculated_price-i.confirmed_cost))
 ON CONFLICT(event_key) DO NOTHING;
 INSERT INTO public.activity_logs(request_id,user_id,action,description)
 VALUES(r.id,p_actor,'if_auto_completed','IF AUTO : polices enregistrées et coût Skyline rapproché.');
 UPDATE public.if_auto_jobs SET completion_result=result WHERE id=j.id;
 RETURN result;
END $$;
CREATE FUNCTION public.alert_if_auto_job(p_request_id uuid,p_token uuid,p_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE r public.insurance_requests%ROWTYPE; j public.if_auto_jobs%ROWTYPE;
BEGIN
 IF p_token IS NULL OR p_code IS NULL OR p_code NOT IN ('credit','price','identity','provider','uncertain_purchase','missing_policy','finalization') THEN
  RAISE EXCEPTION 'Alerte invalide.' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM public.insurance_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO j FROM public.if_auto_jobs WHERE request_id=r.id AND state='reserved' AND lease_token=p_token FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.notification_outbox(event_key,request_id,template,payload)
 VALUES(r.id::text||':if_auto_alert:'||p_code,r.id,'if_auto_alert',jsonb_build_object('requestCode',r.request_code,'code',p_code))
 ON CONFLICT(event_key) DO NOTHING;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.complete_if_auto_job(uuid,uuid,uuid,date,date,jsonb),public.alert_if_auto_job(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_if_auto_job(uuid,uuid,uuid,date,date,jsonb),public.alert_if_auto_job(uuid,uuid,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
