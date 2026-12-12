-- STAGING ONLY: zgqbjbrsagsbliemytqo. Never run on production.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.if_auto_settings,public.if_auto_jobs,public.if_auto_purchase_intents,public.insurance_companies,public.insurance_requests,public.clients,public.cancelled_archive_queue IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready)<>1
 OR EXISTS(SELECT 1 FROM public.if_auto_settings WHERE enabled OR worker_ready)
 OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY')
 OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents)
 OR EXISTS(SELECT 1 FROM public.cancelled_archive_queue)
 OR to_regprocedure('public.if_auto_staging_archive_preview(uuid)') IS NULL
 OR to_regprocedure('public.finalize_cancelled_archive(uuid,jsonb,text,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'empty closed synthetic staging required'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.if_auto_staging_integrated_probe(p_request uuid,p_admin uuid,p_actor uuid,p_sizes integer[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE c uuid:=gen_random_uuid(); pay uuid; stamp timestamptz; op uuid:=gen_random_uuid(); reservation jsonb; token uuid; result jsonb; docs jsonb:='[]'; yr integer; src text; dst text; revision_before bigint; refund_id uuid; refund_result jsonb; refund_date date:=(now() at time zone 'Europe/Istanbul')::date; other_company uuid; other_rate uuid; rate_version timestamptz; acct_op uuid; acct_payload jsonb; acct_result jsonb;
BEGIN
 IF p_request IS NULL OR p_admin IS NULL OR p_actor IS NULL OR p_admin=p_actor OR cardinality(p_sizes) IS DISTINCT FROM 2 OR p_sizes[1] NOT BETWEEN 100 AND 100000 OR p_sizes[2] NOT BETWEEN 100 AND 100000 OR p_sizes[1] IS NULL OR p_sizes[2] IS NULL THEN
  RAISE EXCEPTION 'Invalid synthetic fixture';
 END IF;
 SELECT revision INTO STRICT revision_before FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.cancelled_archive_queue) OR EXISTS(SELECT 1 FROM public.cancelled_request_archives) OR EXISTS(SELECT 1 FROM public.accounting_operations) OR EXISTS(SELECT 1 FROM public.insurance_cost_rate_history) OR EXISTS(SELECT 1 FROM public.insurer_request_events) OR EXISTS(SELECT 1 FROM public.client_refunds) OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.notification_outbox) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents) OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY' AND is_active) THEN RAISE EXCEPTION 'Nonempty fixture or incorrect environment'; END IF;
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
  -- Test ordinary refund and stale queue in a nested rollback; the original
  -- synthetic dossier remains unrefunded for the subsequent purchase fixture.
  BEGIN
   refund_id:=gen_random_uuid();
   PERFORM public.record_client_refund(p_admin,refund_id,pay,10,refund_date,'cash','SYNTHETIC','SYNTHETIC',null);
   reservation:=public.reserve_if_auto_job(p_request);
   IF reservation IS NOT NULL THEN RAISE EXCEPTION 'Refunded queue reservation returned'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=p_request AND state='released') THEN RAISE EXCEPTION 'Refund did not exclude queued dossier'; END IF;
   UPDATE public.if_auto_jobs SET state='queued',released_at=NULL,release_reason=NULL WHERE request_id=p_request;
   -- Separate the mutating RPC from the state read: a single SQL expression
   -- can evaluate its subquery using the snapshot taken before the RPC.
   reservation:=public.reserve_if_auto_job(p_request);
   IF reservation IS NOT NULL THEN RAISE EXCEPTION 'Stale refunded queue reservation returned'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=p_request AND state='released') THEN RAISE EXCEPTION 'Stale refunded queue not released'; END IF;
   RAISE EXCEPTION USING ERRCODE='PZ002',MESSAGE='synthetic refund test rollback';
  EXCEPTION WHEN SQLSTATE 'PZ002' THEN NULL;
  END;
  reservation:=public.reserve_if_auto_job(p_request);
  IF reservation IS NULL OR public.reserve_if_auto_job(p_request) IS NOT NULL THEN RAISE EXCEPTION 'Exclusive reservation failed'; END IF;
  token:=(reservation->>'leaseToken')::uuid;
  -- A reserved dossier cannot enter the archive queue or snapshot path.
  INSERT INTO public.cancelled_archive_queue(request_id) VALUES(p_request);
  IF EXISTS(SELECT 1 FROM public.cancelled_archive_queue WHERE request_id=p_request) THEN RAISE EXCEPTION 'Reserved dossier queued for archive'; END IF;
  BEGIN
   PERFORM public.if_auto_staging_archive_preview(p_request);
   RAISE EXCEPTION 'Reserved dossier archive preview accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  BEGIN
   PERFORM public.record_client_refund(p_admin,gen_random_uuid(),pay,10,refund_date,'cash','SYNTHETIC','SYNTHETIC',null);
   RAISE EXCEPTION 'Reserved dossier refunded';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  result:=public.prepare_if_auto_purchase(p_request,token,'GULF ECO',828,1500,1000,clock_timestamp());
  IF result->>'state' IS DISTINCT FROM 'uncertain' OR public.verify_if_auto_purchase(p_request,token,827,'TEST-DEBIT') THEN RAISE EXCEPTION 'Incorrect financial result'; END IF;
  -- Exercise the repository manual RPC under the exact same open intent.
  BEGIN
   PERFORM public.accounting_write('deposit',jsonb_build_object('operationId',gen_random_uuid(),'insuranceCompanyId',(SELECT id FROM public.insurance_companies WHERE business_code='skyline'),'amount',1,'depositDate',refund_date,'paymentMethod','cash'),p_admin);
   RAISE EXCEPTION 'Manual accounting deposit accepted during intent';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  IF EXISTS(SELECT 1 FROM public.accounting_operations) THEN RAISE EXCEPTION 'Rejected operation persisted'; END IF;
  -- Independent insurer operations are valid even while Skyline is reserved.
  acct_result:=public.accounting_write('create_company',jsonb_build_object('operationId',gen_random_uuid(),'name','SYNTHETIC OTHER','isActive',true),p_admin);
  other_company:=(acct_result->'company'->>'id')::uuid;
  acct_op:=gen_random_uuid();
  acct_payload:=jsonb_build_object('operationId',acct_op,'insuranceCompanyId',other_company,'amount',100,'depositDate',refund_date,'paymentMethod','cash');
  acct_result:=public.accounting_write('deposit',acct_payload,p_admin);
  IF public.accounting_write('deposit',acct_payload,p_admin) IS DISTINCT FROM acct_result THEN RAISE EXCEPTION 'Accounting replay failed'; END IF;
  IF (SELECT sum(amount) FROM public.insurance_company_deposits WHERE insurance_company_id=other_company) IS DISTINCT FROM 100::numeric THEN RAISE EXCEPTION 'Deposit replay duplicated'; END IF;
  PERFORM public.accounting_write('create_rates',jsonb_build_object('operationId',gen_random_uuid(),'insuranceCompanyId',other_company,'effectiveFrom',refund_date,'rows',jsonb_build_array(jsonb_build_object('minAge',18,'maxAge',65,'oneYearCost',10,'twoYearCost',20))),p_admin);
  SELECT id,updated_at INTO STRICT other_rate,rate_version FROM public.insurance_cost_rates WHERE insurance_company_id=other_company AND duration_years=1;
  PERFORM public.accounting_write('update_rate',jsonb_build_object('id',other_rate,'version',rate_version,'minAge',18,'maxAge',65,'realCost',11,'effectiveFrom',refund_date,'isActive',true),p_admin);
  IF NOT EXISTS(SELECT 1 FROM public.insurance_cost_rate_history WHERE insurance_cost_rate_id=other_rate AND real_cost=10 AND changed_by=p_admin) THEN RAISE EXCEPTION 'Rate history not captured'; END IF;
  BEGIN
   PERFORM public.accounting_write('update_rate',jsonb_build_object('id',other_rate,'version',rate_version,'minAge',18,'maxAge',65,'realCost',12,'effectiveFrom',refund_date,'isActive',true),p_admin);
   RAISE EXCEPTION 'Stale accounting version accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  acct_payload:=jsonb_build_object('operationId',gen_random_uuid(),'insuranceCompanyId',other_company,'amount',10,'withdrawalDate',refund_date,'reason','SYNTHETIC');
  acct_result:=public.accounting_write('withdrawal',acct_payload,p_admin);
  IF public.accounting_write('withdrawal',acct_payload,p_admin) IS DISTINCT FROM acct_result THEN RAISE EXCEPTION 'Withdrawal replay failed'; END IF;
  PERFORM public.accounting_write('cancel_withdrawal',jsonb_build_object('operationId',gen_random_uuid(),'id',acct_result->'withdrawal'->>'id'),p_admin);
  IF NOT EXISTS(SELECT 1 FROM public.insurance_company_withdrawals WHERE insurance_company_id=other_company AND cancelled_by=p_admin AND cancelled_at IS NOT NULL) THEN RAISE EXCEPTION 'Withdrawal cancellation not recorded'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.insurer_request_events WHERE request_id=p_request AND snapshot->>'status'='payment_confirmed') THEN RAISE EXCEPTION 'Insurer request history not captured'; END IF;
  BEGIN
   UPDATE public.insurance_cost_rates SET real_cost=829 WHERE insurance_company_id=(SELECT id FROM public.insurance_companies WHERE business_code='skyline');
   RAISE EXCEPTION 'Rate changed during intent';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  BEGIN
   UPDATE public.insurance_company_deposits SET amount=1999 WHERE insurance_company_id=(SELECT id FROM public.insurance_companies WHERE business_code='skyline');
   RAISE EXCEPTION 'Deposit changed during intent';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  BEGIN
   UPDATE public.insurance_companies SET is_active=false WHERE business_code='skyline';
   RAISE EXCEPTION 'Company changed during intent';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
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
  -- Exercise a cancelled completed dossier inside a separate rollback.
  BEGIN
   UPDATE public.insurance_requests SET status='cancelled' WHERE id=p_request;
   INSERT INTO public.cancelled_archive_queue(request_id) VALUES(p_request);
   IF EXISTS(SELECT 1 FROM public.cancelled_archive_queue WHERE request_id=p_request)
    OR NOT EXISTS(SELECT 1 FROM public.if_auto_archive_review WHERE request_id=p_request AND job_state='completed' AND posted)
    OR NOT EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=p_request AND posted_at IS NOT NULL AND confirmed_cost=828)
    THEN RAISE EXCEPTION 'Posted archive hold failed'; END IF;
   BEGIN
    PERFORM public.if_auto_staging_archive_preview(p_request);
    RAISE EXCEPTION 'Posted dossier archive preview accepted';
   EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
   END;
   RAISE EXCEPTION USING ERRCODE='PZ003',MESSAGE='synthetic archive hold rollback';
  EXCEPTION WHEN SQLSTATE 'PZ003' THEN NULL;
  END;
  IF NOT EXISTS(SELECT 1 FROM public.insurance_requests WHERE id=p_request AND status='policy_available')
   OR NOT EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=p_request AND posted_at IS NOT NULL)
   THEN RAISE EXCEPTION 'Archive hold rollback lost evidence'; END IF;
  refund_id:=gen_random_uuid();
  refund_result:=public.record_client_refund(p_admin,refund_id,pay,10,refund_date,'cash','SYNTHETIC','SYNTHETIC',null);
  IF refund_result->>'id' IS DISTINCT FROM refund_id::text OR public.record_client_refund(p_admin,refund_id,pay,10,refund_date,'cash','SYNTHETIC','SYNTHETIC',null) IS DISTINCT FROM refund_result THEN RAISE EXCEPTION 'Completed refund or replay failed'; END IF;
  BEGIN
   UPDATE public.payments SET expected_amount=expected_amount+1 WHERE id=pay;
   RAISE EXCEPTION 'Refunded payment changed';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  refund_result:=public.void_client_refund(p_admin,refund_id,'SYNTHETIC');
  IF refund_result->>'voided_at' IS NULL THEN RAISE EXCEPTION 'Refund void failed'; END IF;
  RAISE EXCEPTION USING ERRCODE='PZ001',MESSAGE='synthetic integration rollback';
 EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.accounting_operations) OR EXISTS(SELECT 1 FROM public.insurance_cost_rate_history) OR EXISTS(SELECT 1 FROM public.insurer_request_events) OR EXISTS(SELECT 1 FROM public.client_refunds) OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.notification_outbox) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents) OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR NOT EXISTS(SELECT 1 FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready AND revision=revision_before) THEN RAISE EXCEPTION 'Rollback invariant failed'; END IF;
 RETURN jsonb_build_object('status','hosted_synthetic_completion_verified','actualStorageMetadataVerified',true,'twoPolicies',true,'exclusiveReservation',true,'wrongDebitRejected',true,'accountingFreezeVerified',true,'refundGuardsVerified',true,'manualAccountingVerified',true,'archiveHoldVerified',true,'incompleteCompletionRejected',true,'idempotentCompletion',true,'uniqueOutbox',true,'rolledBack',true,'automationDisabled',true);
END $$;
REVOKE ALL ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
