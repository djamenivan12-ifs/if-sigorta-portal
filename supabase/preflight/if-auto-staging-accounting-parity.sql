-- STAGING ONLY: zgqbjbrsagsbliemytqo. Never run on production.
-- Original repository RPC/history bodies verified against production catalog.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.if_auto_settings,public.if_auto_jobs,public.if_auto_purchase_intents,public.insurance_companies,public.insurance_requests,public.clients,public.insurance_cost_rates,public.insurance_company_deposits,public.insurance_company_withdrawals,public.client_refunds,public.notification_outbox IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready)<>1
 OR EXISTS(SELECT 1 FROM public.if_auto_settings WHERE enabled OR worker_ready)
 OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY')
 OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents)
 OR EXISTS(SELECT 1 FROM public.client_refunds) OR EXISTS(SELECT 1 FROM public.notification_outbox)
 OR EXISTS(SELECT 1 FROM public.insurance_company_withdrawals)
 OR EXISTS(SELECT 1 FROM public.insurance_cost_rates WHERE min_age IS NULL OR max_age IS NULL OR duration_years IS NULL OR created_at IS NULL OR is_active IS NULL)
 OR to_regclass('public.accounting_operations') IS NOT NULL
 THEN RAISE EXCEPTION 'empty closed synthetic staging required'; END IF;
END $guard$;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE UNIQUE INDEX accounting_company_name_unique ON public.insurance_companies(lower(btrim(name)));
ALTER TABLE public.insurance_cost_rates ALTER COLUMN min_age SET NOT NULL,ALTER COLUMN max_age SET NOT NULL,ALTER COLUMN duration_years SET NOT NULL,ALTER COLUMN is_active SET NOT NULL,ALTER COLUMN is_active SET DEFAULT true,ALTER COLUMN created_at SET NOT NULL,ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.insurance_cost_rates ADD CONSTRAINT accounting_no_overlap EXCLUDE USING gist(insurance_company_id WITH =,duration_years WITH =,effective_from WITH =,int4range(min_age,max_age,'[]') WITH &&) WHERE(is_active);
ALTER TABLE public.insurance_company_deposits ADD COLUMN payment_method text,ADD COLUMN reference text,ADD COLUMN note text,ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.insurance_company_withdrawals ADD COLUMN reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 1000),ADD COLUMN reference text CHECK(length(reference)<=200),ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),ADD COLUMN cancelled_by uuid,ADD CHECK((cancelled_at IS NULL)=(cancelled_by IS NULL));
CREATE INDEX ON public.insurance_company_withdrawals(insurance_company_id,withdrawal_date);
CREATE TABLE public.insurance_cost_rate_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),insurance_cost_rate_id uuid NOT NULL REFERENCES public.insurance_cost_rates(id) ON DELETE CASCADE,insurance_company_id uuid NOT NULL REFERENCES public.insurance_companies(id) ON DELETE CASCADE,min_age int NOT NULL,max_age int NOT NULL,duration_years int NOT NULL CHECK(duration_years IN(1,2)),real_cost numeric(12,2) NOT NULL,effective_from date NOT NULL,is_active boolean NOT NULL,changed_by uuid,changed_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.insurance_cost_rate_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.insurance_cost_rate_history FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.insurance_cost_rate_history TO service_role;
CREATE POLICY staging_history_service ON public.insurance_cost_rate_history TO service_role USING(true) WITH CHECK(true);
create table public.accounting_operations (
 id uuid primary key, actor uuid not null, action text not null, payload jsonb not null,
 result jsonb not null, created_at timestamptz not null default now()
);
alter table public.accounting_operations enable row level security;
revoke all on public.accounting_operations from public,anon,authenticated;
grant select,insert on public.accounting_operations to service_role;

-- All rate updates, including status changes, retain the prior value.
create function public.accounting_rate_history_trigger() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if (old.min_age,old.max_age,old.real_cost,old.effective_from,old.is_active) is distinct from (new.min_age,new.max_age,new.real_cost,new.effective_from,new.is_active) then
 insert into public.insurance_cost_rate_history(insurance_cost_rate_id,insurance_company_id,min_age,max_age,duration_years,real_cost,effective_from,is_active,changed_by,changed_at)
 values(old.id,old.insurance_company_id,old.min_age,old.max_age,old.duration_years,old.real_cost,old.effective_from,old.is_active,nullif(current_setting('app.accounting_actor',true),'')::uuid,clock_timestamp());
 end if;
 return new;
end $$;
create trigger accounting_rate_history before update on public.insurance_cost_rates for each row execute function public.accounting_rate_history_trigger();

create function public.accounting_write_base(p_action text,p_payload jsonb,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 c public.insurance_companies%rowtype; r public.insurance_cost_rates%rowtype;
 d public.insurance_company_deposits%rowtype; op public.accounting_operations%rowtype;
 item jsonb; result jsonb; oid uuid; cid uuid;
begin
 -- Serializes writes through this service; exclusion constraint also covers other writers.
 perform pg_advisory_xact_lock(214701,9313);
 if p_actor is null then raise exception using errcode='22023',message='Actor required'; end if;
 perform set_config('app.accounting_actor',p_actor::text,true);
 if p_action in ('deposit','create_rates','create_company') then
  oid=(p_payload->>'operationId')::uuid;
  if oid is null then raise exception using errcode='22023',message='Operation required'; end if;
  select * into op from public.accounting_operations where id=oid;
  if found then
   if op.actor<>p_actor or op.action<>p_action or op.payload<>p_payload then raise exception using errcode='PT409',message='Operation conflict'; end if;
   return op.result;
  end if;
 end if;
 if p_action in ('deposit','create_rates') then
  cid=(p_payload->>'insuranceCompanyId')::uuid;
  select * into c from public.insurance_companies where id=cid for update;
  if not found or not c.is_active then raise exception using errcode='22023',message='Company unavailable'; end if;
 end if;
 if p_action='deposit' then
  if (p_payload->>'amount')::numeric<=0 or (p_payload->>'amount')::numeric>999999999.99 or (p_payload->>'amount')::numeric<>round((p_payload->>'amount')::numeric,2) then raise exception using errcode='22023',message='Invalid amount'; end if;
  insert into public.insurance_company_deposits(insurance_company_id,amount,deposit_date,payment_method,reference,note,created_by)
  values(cid,(p_payload->>'amount')::numeric,(p_payload->>'depositDate')::date,p_payload->>'paymentMethod',p_payload->>'reference',p_payload->>'note',p_actor) returning * into d;
  result=jsonb_build_object('deposit',to_jsonb(d));
 elsif p_action='create_rates' then
  if jsonb_array_length(p_payload->'rows') not between 1 and 100 then raise exception using errcode='22023',message='Invalid rows'; end if;
  for item in select value from jsonb_array_elements(p_payload->'rows') loop
   insert into public.insurance_cost_rates(insurance_company_id,min_age,max_age,duration_years,real_cost,effective_from,is_active) values
    (cid,(item->>'minAge')::int,(item->>'maxAge')::int,1,(item->>'oneYearCost')::numeric,(p_payload->>'effectiveFrom')::date,true),
    (cid,(item->>'minAge')::int,(item->>'maxAge')::int,2,(item->>'twoYearCost')::numeric,(p_payload->>'effectiveFrom')::date,true);
  end loop;
  result=jsonb_build_object('created',jsonb_array_length(p_payload->'rows')*2);
 elsif p_action='update_rate' then
  select * into r from public.insurance_cost_rates where id=(p_payload->>'id')::uuid for update;
  if not found then raise exception using errcode='P0002',message='Rate missing'; end if;
  if r.updated_at is distinct from (p_payload->>'version')::timestamptz then raise exception using errcode='PT409',message='Rate changed'; end if;
  update public.insurance_cost_rates set min_age=(p_payload->>'minAge')::int,max_age=(p_payload->>'maxAge')::int,real_cost=(p_payload->>'realCost')::numeric,effective_from=(p_payload->>'effectiveFrom')::date,is_active=(p_payload->>'isActive')::boolean,updated_at=clock_timestamp() where id=r.id returning * into r;
  result=jsonb_build_object('rate',to_jsonb(r));
 elsif p_action in ('create_company','update_company') then
  if length(btrim(p_payload->>'name')) not between 1 and 120 or jsonb_typeof(p_payload->'isActive')<>'boolean' then raise exception using errcode='22023',message='Invalid company'; end if;
  if p_action='create_company' then
   insert into public.insurance_companies(name,is_active) values(btrim(p_payload->>'name'),(p_payload->>'isActive')::boolean) returning * into c;
  else
   select * into c from public.insurance_companies where id=(p_payload->>'id')::uuid for update;
   if not found then raise exception using errcode='P0002',message='Company missing'; end if;
   if c.updated_at is distinct from (p_payload->>'version')::timestamptz then raise exception using errcode='PT409',message='Company changed'; end if;
   update public.insurance_companies set name=btrim(p_payload->>'name'),is_active=(p_payload->>'isActive')::boolean,updated_at=clock_timestamp() where id=c.id returning * into c;
  end if;
  result=jsonb_build_object('company',to_jsonb(c));
 else raise exception using errcode='22023',message='Unknown operation';
 end if;
 if oid is not null then insert into public.accounting_operations(id,actor,action,payload,result) values(oid,p_actor,p_action,p_payload,result); end if;
 return result;
end $$;
revoke all on function public.accounting_write_base(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.accounting_write_base(text,jsonb,uuid) to service_role;
revoke all on function public.accounting_rate_history_trigger() from public,anon,authenticated;

create function public.accounting_write(p_action text,p_payload jsonb,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare w public.insurance_company_withdrawals%rowtype; op public.accounting_operations%rowtype;
 cid uuid; oid uuid; val numeric; wd date; today date; available numeric; historical numeric; result jsonb;
begin
 if p_action not in ('withdrawal','cancel_withdrawal') then return public.accounting_write_base(p_action,p_payload,p_actor); end if;
 perform pg_advisory_xact_lock(214701,9313);
 if p_actor is null then raise exception using errcode='22023',message='Actor required'; end if;
 oid=(p_payload->>'operationId')::uuid;
 if oid is null then raise exception using errcode='22023',message='Operation required'; end if;
 select * into op from public.accounting_operations where id=oid;
 if found then
  if op.actor<>p_actor or op.action<>p_action or op.payload<>p_payload then raise exception using errcode='PT409',message='Operation conflict'; end if;
  return op.result;
 end if;
 today=(now() at time zone 'Europe/Istanbul')::date;
 if p_action='cancel_withdrawal' then
  select * into w from public.insurance_company_withdrawals where id=(p_payload->>'id')::uuid for update;
  if not found then raise exception using errcode='P0002',message='Withdrawal missing'; end if;
  if w.cancelled_at is null then
   update public.insurance_company_withdrawals set cancelled_at=clock_timestamp(),cancelled_by=p_actor where id=w.id returning * into w;
  end if;
 else
  cid=(p_payload->>'insuranceCompanyId')::uuid;
  perform 1 from public.insurance_companies where id=cid and is_active for update;
  if not found then raise exception using errcode='22023',message='Company unavailable'; end if;
  val=(p_payload->>'amount')::numeric; wd=(p_payload->>'withdrawalDate')::date;
  if val is null or val<=0 or val>999999999.99 or val<>round(val,2) or wd is null or wd>today
    or length(btrim(coalesce(p_payload->>'reason',''))) not between 1 and 1000 then
   raise exception using errcode='22023',message='Invalid withdrawal';
  end if;
  -- This lock also serializes against policy transitions made by existing routes.
  lock table public.insurance_requests in share row exclusive mode;
  if exists(select 1 from public.insurance_requests where insurance_company_id=cid and status in ('policy_available','policy_preparation') and
    (actual_insurance_cost is null or actual_insurance_cost<0 or insurance_company_selected_at is null)) then
   raise exception using errcode='P0001',message='Unknown insurer commitments';
  end if;
  select coalesce(sum(amount),0) into available from public.insurance_company_deposits where insurance_company_id=cid and deposit_date<=today;
  available=available-coalesce((select sum(amount) from public.insurance_company_withdrawals where insurance_company_id=cid and cancelled_at is null),0)
    -coalesce((select sum(actual_insurance_cost) from public.insurance_requests where insurance_company_id=cid and status in ('policy_available','policy_preparation')),0);
  select coalesce(sum(amount),0) into historical from public.insurance_company_deposits where insurance_company_id=cid and deposit_date<=wd;
  historical=historical-coalesce((select sum(amount) from public.insurance_company_withdrawals where insurance_company_id=cid and withdrawal_date<=wd and (cancelled_at is null or (cancelled_at at time zone 'Europe/Istanbul')::date>wd)),0)
   -coalesce((select sum(actual_insurance_cost) from public.insurance_requests where insurance_company_id=cid and status='policy_available' and (insurance_company_selected_at at time zone 'Europe/Istanbul')::date<=wd),0);
  if val>available or val>historical then raise exception using errcode='P0001',message='Insufficient insurer balance'; end if;
  insert into public.insurance_company_withdrawals(insurance_company_id,amount,withdrawal_date,reason,reference,created_by)
  values(cid,val,wd,btrim(p_payload->>'reason'),p_payload->>'reference',p_actor) returning * into w;
 end if;
 result=jsonb_build_object('withdrawal',to_jsonb(w));
 insert into public.accounting_operations(id,actor,action,payload,result) values(oid,p_actor,p_action,p_payload,result);
 return result;
end $$;
revoke all on function public.accounting_write(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.accounting_write(text,jsonb,uuid) to service_role;

CREATE FUNCTION public.insurer_business_code_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN IF OLD.business_code IS NOT NULL AND NEW.business_code IS DISTINCT FROM OLD.business_code THEN RAISE EXCEPTION 'Insurer business code is immutable';END IF;RETURN NEW;END $$;
CREATE TRIGGER insurer_business_code_immutable BEFORE UPDATE ON public.insurance_companies FOR EACH ROW EXECUTE FUNCTION public.insurer_business_code_immutable();
REVOKE ALL ON FUNCTION public.insurer_business_code_immutable() FROM PUBLIC,anon,authenticated;
CREATE TABLE public.insurer_request_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,request_id uuid NOT NULL,
 captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),event_type text NOT NULL CHECK(event_type IN ('baseline','change','delete')),snapshot jsonb NOT NULL);
CREATE TABLE public.accounting_capture_metadata(id boolean PRIMARY KEY DEFAULT true CHECK(id),started_at timestamptz NOT NULL DEFAULT clock_timestamp());
INSERT INTO public.accounting_capture_metadata DEFAULT VALUES;
ALTER TABLE public.insurer_request_events ENABLE ROW LEVEL SECURITY;ALTER TABLE public.accounting_capture_metadata ENABLE ROW LEVEL SECURITY;
CREATE POLICY ledger_service ON public.insurer_request_events TO service_role USING(true) WITH CHECK(true);
CREATE POLICY capture_service ON public.accounting_capture_metadata TO service_role USING(true) WITH CHECK(true);
REVOKE ALL ON public.insurer_request_events,public.accounting_capture_metadata FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.insurer_request_events,public.accounting_capture_metadata TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.insurer_request_events_id_seq TO service_role;
CREATE INDEX insurer_event_lookup ON public.insurer_request_events(request_id,captured_at DESC,id DESC);
CREATE FUNCTION public.insurer_request_snapshot(r public.insurance_requests) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('id',r.id,'request_code',r.request_code,'partner_id',r.partner_id,'insurance_company_id',r.insurance_company_id,'calculated_age',r.calculated_age,'insurance_duration_years',r.insurance_duration_years,'actual_insurance_cost',r.actual_insurance_cost,'insurance_company_selected_at',r.insurance_company_selected_at,'status',r.status);
$$;
INSERT INTO public.insurer_request_events(request_id,event_type,snapshot) SELECT id,'baseline',public.insurer_request_snapshot(r) FROM public.insurance_requests r;
CREATE FUNCTION public.capture_insurer_request() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN INSERT INTO public.insurer_request_events(request_id,event_type,snapshot) VALUES(OLD.id,'delete',public.insurer_request_snapshot(OLD));RETURN OLD;
 ELSIF TG_OP='INSERT' OR public.insurer_request_snapshot(OLD) IS DISTINCT FROM public.insurer_request_snapshot(NEW) THEN INSERT INTO public.insurer_request_events(request_id,event_type,snapshot) VALUES(NEW.id,'change',public.insurer_request_snapshot(NEW));END IF;RETURN NEW;
END $$;
CREATE TRIGGER capture_insurer_request AFTER INSERT OR UPDATE OR DELETE ON public.insurance_requests FOR EACH ROW EXECUTE FUNCTION public.capture_insurer_request();
CREATE FUNCTION public.accounting_state_at(p_day date) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('covered',p_day>=(SELECT (started_at AT TIME ZONE 'Europe/Istanbul')::date FROM public.accounting_capture_metadata),
 'startedAt',(SELECT started_at FROM public.accounting_capture_metadata),
 'requests',(SELECT coalesce(jsonb_agg(snapshot),'[]') FROM (SELECT DISTINCT ON(request_id) event_type,snapshot FROM public.insurer_request_events WHERE captured_at < ((p_day+1)::timestamp AT TIME ZONE 'Europe/Istanbul') ORDER BY request_id,captured_at DESC,id DESC) t WHERE event_type<>'delete'));
$$;
REVOKE ALL ON FUNCTION public.insurer_request_snapshot(public.insurance_requests),public.capture_insurer_request(),public.accounting_state_at(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.insurer_request_snapshot(public.insurance_requests),public.capture_insurer_request(),public.accounting_state_at(date) TO service_role;

CREATE OR REPLACE FUNCTION public.if_auto_staging_integrated_probe(p_request uuid,p_admin uuid,p_actor uuid,p_sizes integer[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE c uuid:=gen_random_uuid(); pay uuid; stamp timestamptz; op uuid:=gen_random_uuid(); reservation jsonb; token uuid; result jsonb; docs jsonb:='[]'; yr integer; src text; dst text; revision_before bigint; refund_id uuid; refund_result jsonb; refund_date date:=(now() at time zone 'Europe/Istanbul')::date; other_company uuid; other_rate uuid; rate_version timestamptz; acct_op uuid; acct_payload jsonb; acct_result jsonb;
BEGIN
 IF p_request IS NULL OR p_admin IS NULL OR p_actor IS NULL OR p_admin=p_actor OR cardinality(p_sizes) IS DISTINCT FROM 2 OR p_sizes[1] NOT BETWEEN 100 AND 100000 OR p_sizes[2] NOT BETWEEN 100 AND 100000 OR p_sizes[1] IS NULL OR p_sizes[2] IS NULL THEN
  RAISE EXCEPTION 'Invalid synthetic fixture';
 END IF;
 SELECT revision INTO STRICT revision_before FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.accounting_operations) OR EXISTS(SELECT 1 FROM public.insurance_cost_rate_history) OR EXISTS(SELECT 1 FROM public.insurer_request_events) OR EXISTS(SELECT 1 FROM public.client_refunds) OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.notification_outbox) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents) OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY' AND is_active) THEN RAISE EXCEPTION 'Nonempty fixture or incorrect environment'; END IF;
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
 RETURN jsonb_build_object('status','hosted_synthetic_completion_verified','actualStorageMetadataVerified',true,'twoPolicies',true,'exclusiveReservation',true,'wrongDebitRejected',true,'accountingFreezeVerified',true,'refundGuardsVerified',true,'manualAccountingVerified',true,'incompleteCompletionRejected',true,'idempotentCompletion',true,'uniqueOutbox',true,'rolledBack',true,'automationDisabled',true);
END $$;
REVOKE ALL ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_staging_integrated_probe(uuid,uuid,uuid,integer[]) TO service_role;
NOTIFY pgrst,'reload schema';


COMMIT;
