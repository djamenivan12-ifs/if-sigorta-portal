-- STAGING ONLY: zgqbjbrsagsbliemytqo. Never run on production.
-- Existing retired pricing function taken from the repository migration.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.if_auto_settings,public.if_auto_jobs,public.if_auto_purchase_intents,public.insurance_companies,public.insurance_requests,public.clients,public.insurance_nationality_rates IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM public.if_auto_settings WHERE agent_code='if_auto' AND NOT enabled AND NOT worker_ready)<>1
 OR EXISTS(SELECT 1 FROM public.if_auto_settings WHERE enabled OR worker_ready)
 OR NOT EXISTS(SELECT 1 FROM public.insurance_companies WHERE business_code='skyline' AND name='SYNTHETIC SKYLINE - TEST ONLY')
 OR EXISTS(SELECT 1 FROM public.insurance_requests) OR EXISTS(SELECT 1 FROM public.clients)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs) OR EXISTS(SELECT 1 FROM public.if_auto_purchase_intents)
 OR EXISTS(SELECT 1 FROM public.insurance_nationality_rates)
 OR to_regprocedure('public.enforce_nationality_request_cost()') IS NOT NULL
 OR to_regprocedure('public.nationality_rate_immutable()') IS NOT NULL
 THEN RAISE EXCEPTION 'empty closed synthetic staging required'; END IF;
END $guard$;
create or replace function public.enforce_nationality_request_cost() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare r public.insurance_nationality_rates%rowtype; standard public.insurance_cost_rates%rowtype; begin
 if tg_op='INSERT' and new.nationality_rate_id is not null then
  raise exception using errcode='22023',message='Nationality pricing is retired';
 end if;
 if tg_op='UPDATE' and old.nationality_rate_id is null and new.nationality_rate_id is not null then
  raise exception using errcode='22023',message='Nationality pricing is retired';
 end if;
 if tg_op='UPDATE' and old.nationality_rate_id is not null and new.nationality_rate_id is distinct from old.nationality_rate_id then
  raise exception using errcode='22023',message='Quote tariff cannot be replaced';
 end if;
 if new.nationality_rate_id is not null then
  select * into r from public.insurance_nationality_rates where id=new.nationality_rate_id;
  if not found or new.calculated_age not between r.min_age and r.max_age or new.insurance_duration_years not in (1,2) then
   raise exception using errcode='22023',message='Quote tariff does not match dossier';
  end if;
  if (new.created_at at time zone 'Europe/Istanbul')::date<r.effective_from then
   raise exception using errcode='22023',message='Quote predates nationality grid';
  end if;
  if new.partner_id is null and new.calculated_price is distinct from
    (case when new.insurance_duration_years=1 then r.one_year_price else r.two_year_price end) then
   raise exception using errcode='22023',message='Client price must match frozen quote';
  end if;
  -- Retain costs already frozen before retirement. For an unassigned legacy
  -- quote, the first insurer selection uses the same standard rate as everyone.
  if tg_op='UPDATE' and old.insurance_company_id is not null then
   if (new.insurance_company_id,new.insurance_cost_rate_id,new.actual_insurance_cost)
      is distinct from (old.insurance_company_id,old.insurance_cost_rate_id,old.actual_insurance_cost) then
    raise exception using errcode='22023',message='Frozen insurer cost cannot be replaced';
   end if;
  elsif new.insurance_company_id is not null then
   select * into standard from public.insurance_cost_rates
    where insurance_company_id=new.insurance_company_id and is_active
      and duration_years=new.insurance_duration_years
      and new.calculated_age between min_age and max_age
      and effective_from <= (now() at time zone 'Europe/Istanbul')::date
    order by effective_from desc,created_at desc limit 1;
   if not found or new.insurance_cost_rate_id is distinct from standard.id
      or new.actual_insurance_cost is distinct from standard.real_cost then
    raise exception using errcode='22023',message='Insurer cost must match standard rate';
   end if;
  end if;
 end if;
 return new;
end $$;
CREATE FUNCTION public.nationality_rate_immutable() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Add a new effective grid instead of modifying an existing quote rate'; END $$;
REVOKE ALL ON FUNCTION public.enforce_nationality_request_cost(),public.nationality_rate_immutable() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_nationality_request_cost(),public.nationality_rate_immutable() TO service_role;
CREATE TRIGGER enforce_nationality_request_cost BEFORE INSERT OR UPDATE ON public.insurance_requests
FOR EACH ROW EXECUTE FUNCTION public.enforce_nationality_request_cost();
CREATE TRIGGER nationality_rate_immutable BEFORE DELETE OR UPDATE ON public.insurance_nationality_rates
FOR EACH ROW EXECUTE FUNCTION public.nationality_rate_immutable();
-- A retired writer is absent in staging; if introduced later, it must not be callable.
DO $verify$
DECLARE grid_id uuid; company_id uuid; msg text;
BEGIN
 IF to_regprocedure('public.create_nationality_grid(uuid,uuid,date,date,jsonb)') IS NOT NULL THEN
  RAISE EXCEPTION 'unexpected retired writer in staging';
 END IF;
 BEGIN
  SELECT id INTO STRICT company_id FROM public.insurance_companies WHERE business_code='skyline';
  INSERT INTO public.insurance_nationality_rates(insurance_company_id,nationality,min_age,max_age,one_year_cost,two_year_cost,one_year_price,two_year_price,effective_from)
  VALUES(company_id,'CG',0,120,100,200,120,240,'2026-09-17') RETURNING id INTO grid_id;
  BEGIN
   UPDATE public.insurance_nationality_rates SET one_year_cost=101 WHERE id=grid_id;
   RAISE EXCEPTION 'historical rate update accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
   GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT;
   IF msg<>'Add a new effective grid instead of modifying an existing quote rate' THEN RAISE; END IF;
  END;
  BEGIN
   DELETE FROM public.insurance_nationality_rates WHERE id=grid_id;
   RAISE EXCEPTION 'historical rate deletion accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
   GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT;
   IF msg<>'Add a new effective grid instead of modifying an existing quote rate' THEN RAISE; END IF;
  END;
  BEGIN
   INSERT INTO public.insurance_requests(nationality_rate_id) VALUES(grid_id);
   RAISE EXCEPTION 'retired tariff accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
   GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT;
   IF msg<>'Nationality pricing is retired' THEN RAISE; END IF;
  END;
  RAISE EXCEPTION USING ERRCODE='PZ001',MESSAGE='synthetic nationality test rollback';
 EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.insurance_nationality_rates) OR EXISTS(SELECT 1 FROM public.insurance_requests)
 THEN RAISE EXCEPTION 'synthetic nationality data remains'; END IF;
END $verify$;
NOTIFY pgrst,'reload schema';
COMMIT;
