-- STAGING ONLY: zgqbjbrsagsbliemytqo. Never use production.
-- Production RPC bodies match the original refund migration with PT409 normalization.
-- Conservative history guard: no delete exception until archive parity is implemented.
-- No refund-proof bucket: this phase uses null proof in synthetic rollback tests.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.if_auto_settings,public.if_auto_jobs,public.if_auto_purchase_intents,public.insurance_companies,public.insurance_requests,public.clients,public.payments,public.notification_outbox IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready)<>1
 OR EXISTS(SELECT 1 FROM public.if_auto_settings WHERE enabled OR worker_ready)
 OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY')
 OR EXISTS(SELECT 1 FROM public.insurance_requests)
 OR EXISTS(SELECT 1 FROM public.clients)
 OR EXISTS(SELECT 1 FROM public.payments)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs)
 OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents)
 OR EXISTS(SELECT 1 FROM public.notification_outbox)
 OR to_regclass('public.client_refunds') IS NOT NULL
 THEN RAISE EXCEPTION 'empty closed synthetic staging required'; END IF;
END $guard$;
create table public.client_refunds (
 id uuid primary key,
 payment_id uuid not null references public.payments(id) on delete restrict,
 request_id uuid not null references public.insurance_requests(id) on delete restrict,
 amount numeric(12,2) not null check(amount>0 and amount<=999999999.99),
 refund_date date not null,
 payment_method text not null check(payment_method in ('bank_transfer','cash','card','other')),
 reason text not null check(length(btrim(reason)) between 1 and 1000),
 reference text not null check(length(btrim(reference)) between 1 and 200),
 proof_path text,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 voided_at timestamptz,
 voided_by uuid,
 void_reason text,
 check ((voided_at is null and voided_by is null and void_reason is null) or
        (voided_at is not null and voided_by is not null and length(btrim(void_reason)) between 1 and 1000))
);
alter table public.client_refunds enable row level security;
create policy client_refunds_service on public.client_refunds to service_role using (true) with check (true);
revoke all on public.client_refunds from public,anon,authenticated;
grant select,insert,update on public.client_refunds to service_role;
create index client_refunds_payment_idx on public.client_refunds(payment_id);
create index client_refunds_request_idx on public.client_refunds(request_id);
create index client_refunds_date_idx on public.client_refunds(refund_date);

create function public.guard_client_refund_history() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then raise exception 'Refund history is permanent' using errcode='22023'; end if;
 if (to_jsonb(new)-'voided_at'-'voided_by'-'void_reason') is distinct from
    (to_jsonb(old)-'voided_at'-'voided_by'-'void_reason') or old.voided_at is not null or new.voided_at is null then
  raise exception 'Only a first, documented void is permitted' using errcode='22023';
 end if;
 return new;
end $$;
create trigger guard_client_refund_history before update or delete on public.client_refunds
for each row execute function public.guard_client_refund_history();

create function public.record_client_refund(p_actor uuid,p_id uuid,p_payment uuid,p_amount numeric,p_date date,p_method text,p_reason text,p_reference text,p_proof text default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.payments%rowtype; r public.client_refunds%rowtype; total numeric;
begin
 if not exists(select 1 from auth.users where id=p_actor and raw_app_meta_data->>'role'='admin') then
  raise exception 'Administrator required' using errcode='42501'; end if;
 if p_id is null or p_payment is null or p_amount is null or p_amount<=0 or p_amount>999999999.99 or p_amount<>round(p_amount,2)
 or p_date is null or p_date>(now() at time zone 'Europe/Istanbul')::date
 or p_method is null or p_method not in ('bank_transfer','cash','card','other')
 or length(btrim(coalesce(p_reason,''))) not between 1 and 1000
 or length(btrim(coalesce(p_reference,''))) not between 1 and 200
 or (p_proof is not null and p_proof !~ ('^'||p_actor::text||'/'||p_id::text||'/[0-9a-f]{64}\.(pdf|png|jpg)$')) then
  raise exception 'Invalid refund' using errcode='22023'; end if;
 -- All refunds of this payment serialize here, including concurrent partial refunds.
 select * into p from public.payments where id=p_payment for update;
 if not found then raise exception 'Payment not found' using errcode='P0002'; end if;
 select * into r from public.client_refunds where id=p_id;
 if found then
  if (r.payment_id,r.amount,r.refund_date,r.payment_method,r.reason,r.reference,r.proof_path,r.created_by)
    is distinct from (p_payment,p_amount,p_date,p_method,btrim(p_reason),btrim(p_reference),p_proof,p_actor) then
   raise exception 'Operation conflict' using errcode='PT409'; end if;
  return to_jsonb(r);
 end if;
 if p.status<>'confirmed' or p.expected_amount is null or p.expected_amount<=0 then
  raise exception 'Confirmed payment required' using errcode='P0001'; end if;
 if p.verified_at is null or p_date<(p.verified_at at time zone 'Europe/Istanbul')::date then
  raise exception 'Refund must follow confirmation' using errcode='22023'; end if;
 select coalesce(sum(amount),0) into total from public.client_refunds where payment_id=p_payment and voided_at is null;
 if total+p_amount>p.expected_amount then raise exception 'Refund exceeds collected payment' using errcode='P0001'; end if;
 insert into public.client_refunds(id,payment_id,request_id,amount,refund_date,payment_method,reason,reference,proof_path,created_by)
 values(p_id,p_payment,p.request_id,p_amount,p_date,p_method,btrim(p_reason),btrim(p_reference),p_proof,p_actor) returning * into r;
 return to_jsonb(r);
end $$;

create function public.void_client_refund(p_actor uuid,p_id uuid,p_reason text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.client_refunds%rowtype; pid uuid;
begin
 if not exists(select 1 from auth.users where id=p_actor and raw_app_meta_data->>'role'='admin') then
  raise exception 'Administrator required' using errcode='42501'; end if;
 if length(btrim(coalesce(p_reason,''))) not between 1 and 1000 then raise exception 'Reason required' using errcode='22023'; end if;
 select payment_id into pid from public.client_refunds where id=p_id;
 if not found then raise exception 'Refund not found' using errcode='P0002'; end if;
 perform 1 from public.payments where id=pid for update;
 select * into r from public.client_refunds where id=p_id for update;
 if r.voided_at is not null then return to_jsonb(r); end if;
 update public.client_refunds set voided_at=clock_timestamp(),voided_by=p_actor,void_reason=btrim(p_reason) where id=p_id returning * into r;
 return to_jsonb(r);
end $$;

create function public.guard_refunded_payment() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if exists(select 1 from public.client_refunds where payment_id=old.id and voided_at is null)
 and (new.request_id,new.expected_amount,new.status,new.verified_at) is distinct from (old.request_id,old.expected_amount,old.status,old.verified_at) then
  raise exception 'Payment has recorded refunds' using errcode='22023'; end if;
 return new;
end $$;
create trigger guard_refunded_payment before update on public.payments for each row execute function public.guard_refunded_payment();
revoke all on function public.record_client_refund(uuid,uuid,uuid,numeric,date,text,text,text,text),public.void_client_refund(uuid,uuid,text),public.guard_client_refund_history(),public.guard_refunded_payment() from public,anon,authenticated;
grant execute on function public.record_client_refund(uuid,uuid,uuid,numeric,date,text,text,text,text),public.void_client_refund(uuid,uuid,text) to service_role;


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

CREATE OR REPLACE FUNCTION public.if_auto_staging_integrated_probe(p_request uuid,p_admin uuid,p_actor uuid,p_sizes integer[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE c uuid:=gen_random_uuid(); pay uuid; stamp timestamptz; op uuid:=gen_random_uuid(); reservation jsonb; token uuid; result jsonb; docs jsonb:='[]'; yr integer; src text; dst text; revision_before bigint; refund_id uuid; refund_result jsonb; refund_date date:=(now() at time zone 'Europe/Istanbul')::date;
BEGIN
 IF p_request IS NULL OR p_admin IS NULL OR p_actor IS NULL OR p_admin=p_actor OR cardinality(p_sizes) IS DISTINCT FROM 2 OR p_sizes[1] NOT BETWEEN 100 AND 100000 OR p_sizes[2] NOT BETWEEN 100 AND 100000 OR p_sizes[1] IS NULL OR p_sizes[2] IS NULL THEN
  RAISE EXCEPTION 'Invalid synthetic fixture';
 END IF;
 SELECT revision INTO STRICT revision_before FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.client_refunds) OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.notification_outbox) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents) OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY' AND is_active) THEN RAISE EXCEPTION 'Nonempty fixture or incorrect environment'; END IF;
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
   IF NOT EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=p_request AND state='released') OR public.reserve_if_auto_job(p_request) IS NOT NULL THEN RAISE EXCEPTION 'Refund did not exclude queued dossier'; END IF;
   UPDATE public.if_auto_jobs SET state='queued',released_at=NULL,release_reason=NULL WHERE request_id=p_request;
   IF public.reserve_if_auto_job(p_request) IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=p_request AND state='released') THEN RAISE EXCEPTION 'Stale refunded queue accepted'; END IF;
   RAISE EXCEPTION USING ERRCODE='PZ002',MESSAGE='synthetic refund test rollback';
  EXCEPTION WHEN SQLSTATE 'PZ002' THEN NULL;
  END;
  reservation:=public.reserve_if_auto_job(p_request);
  IF reservation IS NULL OR public.reserve_if_auto_job(p_request) IS NOT NULL THEN RAISE EXCEPTION 'Exclusive reservation failed'; END IF;
  token:=(reservation->>'leaseToken')::uuid;
  BEGIN
   PERFORM public.record_client_refund(p_admin,gen_random_uuid(),pay,10,refund_date,'cash','SYNTHETIC','SYNTHETIC',null);
   RAISE EXCEPTION 'Reserved dossier refunded';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  result:=public.prepare_if_auto_purchase(p_request,token,'GULF ECO',828,1500,1000,clock_timestamp());
  IF result->>'state' IS DISTINCT FROM 'uncertain' OR public.verify_if_auto_purchase(p_request,token,827,'TEST-DEBIT') THEN RAISE EXCEPTION 'Incorrect financial result'; END IF;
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
 IF EXISTS(SELECT 1 FROM public.client_refunds) OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.notification_outbox) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents) OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR NOT EXISTS(SELECT 1 FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready AND revision=revision_before) THEN RAISE EXCEPTION 'Rollback invariant failed'; END IF;
 RETURN jsonb_build_object('status','hosted_synthetic_completion_verified','actualStorageMetadataVerified',true,'twoPolicies',true,'exclusiveReservation',true,'wrongDebitRejected',true,'accountingFreezeVerified',true,'refundGuardsVerified',true,'incompleteCompletionRejected',true,'idempotentCompletion',true,'uniqueOutbox',true,'rolledBack',true,'automationDisabled',true);
END $$;
REVOKE ALL ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) TO service_role;
NOTIFY pgrst,'reload schema';

COMMIT;
