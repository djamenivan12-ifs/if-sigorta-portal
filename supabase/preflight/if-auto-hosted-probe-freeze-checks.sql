BEGIN;
CREATE OR REPLACE FUNCTION public.if_auto_staging_integrated_probe(p_request uuid,p_admin uuid,p_actor uuid,p_sizes integer[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE c uuid:=gen_random_uuid(); pay uuid; stamp timestamptz; op uuid:=gen_random_uuid(); reservation jsonb; token uuid; result jsonb; docs jsonb:='[]'; yr integer; src text; dst text; revision_before bigint;
BEGIN
 IF p_request IS NULL OR p_admin IS NULL OR p_actor IS NULL OR p_admin=p_actor OR cardinality(p_sizes) IS DISTINCT FROM 2 OR p_sizes[1] NOT BETWEEN 100 AND 100000 OR p_sizes[2] NOT BETWEEN 100 AND 100000 OR p_sizes[1] IS NULL OR p_sizes[2] IS NULL THEN
  RAISE EXCEPTION 'Invalid synthetic fixture';
 END IF;
 SELECT revision INTO STRICT revision_before FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.notification_outbox) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents) OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY' AND is_active) THEN RAISE EXCEPTION 'Nonempty fixture or incorrect environment'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_admin AND raw_app_meta_data->>'role'='admin' AND raw_app_meta_data->>'if_auto_test_run'=p_request::text) OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND raw_app_meta_data->>'role'='agent' AND raw_app_meta_data->>'automation_agent'='if_auto' AND raw_app_meta_data->>'if_auto_test_run'=p_request::text) THEN RAISE EXCEPTION 'Fixture actors required'; END IF;
 FOR yr IN 1..2 LOOP
  src:='pending/if-auto/'||p_request||'/'||yr||'.pdf';
  dst:=p_request||'/insurance_policy/year_'||yr||'/'||yr||'.pdf';
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id='insurance-documents' AND name IN (src,dst) AND metadata->>'size'=p_sizes[yr]::text AND metadata->>'mimetype'='application/pdf')<>2 THEN RAISE EXCEPTION 'Fixture storage objects not verified'; END IF;
  docs:=docs||jsonb_build_array(jsonb_build_object('policyYear',yr,'pendingPath',src,'finalPath',dst,'originalFileName','SYNTHETIC-TEST.pdf','mimeType','application/pdf','fileSize',p_sizes[yr]));
 END LOOP;
 -- All mutations in this subtransaction are rolled back on the success sentinel.
 BEGIN
  INSERT INTO public.clients(id,first_name,last_name,father_name,birth_date,gender,nationality,whatsapp_country_code,whatsapp_number,street,building_number) VALUES(c,'SYNTHETIC','TEST','TEST','2000-01-01','male','CM','+000','000000','TEST','1');
  PERFORM public.set_if_auto_enabled(p_admin,true,revision_before);
  UPDATE public.if_auto_settings SET worker_ready=true WHERE agent_code='if_auto';
  INSERT INTO public.insurance_requests(id,client_id,request_code,passport_number,has_kimlik,insurance_start_date,insurance_duration_years,calculated_age,calculated_price,status,source,preferred_language) VALUES(p_request,c,'TEST-HOSTED-FLOW','TEST0001',false,'2027-01-01',2,26,1200,'payment_review','direct','fr');
  INSERT INTO public.payments(request_id,payment_method,expected_amount,status,submitted_at) VALUES(p_request,'bank_transfer',1200,'submitted',clock_timestamp()) RETURNING id,submitted_at INTO pay,stamp;
  result:=public.decide_payment(p_request,pay,stamp,'confirm_payment',null,p_admin,op);
  IF result->>'status' IS DISTINCT FROM 'payment_confirmed' OR public.decide_payment(p_request,pay,stamp,'confirm_payment',null,p_admin,op) IS DISTINCT FROM result THEN RAISE EXCEPTION 'Payment confirmation/replay failed'; END IF;
  reservation:=public.reserve_if_auto_job(p_request);
  IF reservation IS NULL OR public.reserve_if_auto_job(p_request) IS NOT NULL THEN RAISE EXCEPTION 'Exclusive reservation failed'; END IF;
  token:=(reservation->>'leaseToken')::uuid;
  result:=public.prepare_if_auto_purchase(p_request,token,'GULF ECO',828,1500,1000,clock_timestamp());
  IF result->>'state' IS DISTINCT FROM 'uncertain' OR public.verify_if_auto_purchase(p_request,token,827,'TEST-DEBIT') THEN RAISE EXCEPTION 'Incorrect financial result'; END IF;
  BEGIN
   UPDATE public.insurance_cost_rates SET real_cost=829 WHERE insurance_company_id=(SELECT id FROM public.insurance_companies WHERE business_code='skyline');
   RAISE EXCEPTION 'Rate changed during intent';
  EXCEPTION WHEN serialization_failure THEN NULL;
  END;
  BEGIN
   UPDATE public.insurance_company_deposits SET amount=1999 WHERE insurance_company_id=(SELECT id FROM public.insurance_companies WHERE business_code='skyline');
   RAISE EXCEPTION 'Deposit changed during intent';
  EXCEPTION WHEN serialization_failure THEN NULL;
  END;
  BEGIN
   UPDATE public.insurance_companies SET is_active=false WHERE business_code='skyline';
   RAISE EXCEPTION 'Company changed during intent';
  EXCEPTION WHEN serialization_failure THEN NULL;
  END;
  IF NOT public.verify_if_auto_purchase(p_request,token,828,'TEST-DEBIT') THEN RAISE EXCEPTION 'Debit reconciliation failed'; END IF;
  PERFORM public.set_if_auto_enabled(p_admin,false,revision_before+1);
  UPDATE public.if_auto_settings SET worker_ready=false WHERE agent_code='if_auto';
  PERFORM public.prepare_document_copy(docs->0->>'pendingPath',docs->0->>'finalPath',p_request);
  BEGIN
   PERFORM public.complete_if_auto_job(p_request,token,p_actor,'2027-01-01','2029-01-01',docs);
   RAISE EXCEPTION 'Missing second preparation accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF EXISTS(SELECT 1 FROM public.insurance_policies WHERE request_id=p_request) THEN RAISE EXCEPTION 'Incomplete completion persisted'; END IF;
  PERFORM public.prepare_document_copy(docs->1->>'pendingPath',docs->1->>'finalPath',p_request);
  result:=public.complete_if_auto_job(p_request,token,p_actor,'2027-01-01','2029-01-01',docs);
  IF result->>'status' IS DISTINCT FROM 'policy_available' OR result->>'completed' IS DISTINCT FROM 'true' OR public.complete_if_auto_job(p_request,token,p_actor,'2027-01-01','2029-01-01',docs) IS DISTINCT FROM result THEN RAISE EXCEPTION 'Completion/replay failed'; END IF;
  IF (SELECT count(*) FROM public.insurance_policies WHERE request_id=p_request)<>2 OR (SELECT count(*) FROM public.notification_outbox WHERE request_id=p_request AND template='if_auto_completed')<>1 OR (SELECT count(*) FROM public.notification_outbox WHERE request_id=p_request AND template='policy_available')<>1 OR NOT EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=p_request AND posted_at IS NOT NULL) THEN RAISE EXCEPTION 'Completion invariants failed'; END IF;
  RAISE EXCEPTION USING ERRCODE='PZ001',MESSAGE='synthetic integration rollback';
 EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.notification_outbox) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents) OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR NOT EXISTS(SELECT 1 FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready AND revision=revision_before) THEN RAISE EXCEPTION 'Rollback invariant failed'; END IF;
 RETURN jsonb_build_object('status','hosted_synthetic_completion_verified','actualStorageMetadataVerified',true,'twoPolicies',true,'exclusiveReservation',true,'wrongDebitRejected',true,'accountingFreezeVerified',true,'incompleteCompletionRejected',true,'idempotentCompletion',true,'uniqueOutbox',true,'rolledBack',true,'automationDisabled',true);
END $$;
REVOKE ALL ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;