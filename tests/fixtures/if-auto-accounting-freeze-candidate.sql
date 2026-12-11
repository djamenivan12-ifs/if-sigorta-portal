-- STAGING/DISPOSABLE CANDIDATE ONLY. Do not install in production.
-- Freeze all modeled Skyline balance/rate changes while an unposted intent
-- exists. Existing automatic completion remains the sole narrow exception
-- in the earlier new-commitment guard; this guard covers OLD commitments.
BEGIN;
CREATE FUNCTION public.if_auto_lock_unchanged_company(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_id IS NULL THEN RETURN; END IF;
 PERFORM 1 FROM public.insurance_companies WHERE id=p_id AND business_code='skyline' FOR UPDATE NOWAIT;
 IF FOUND AND EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE company_id=p_id AND posted_at IS NULL) THEN
  RAISE EXCEPTION 'Skyline reconciliation pending' USING ERRCODE='40001';
 END IF;
END $$;
CREATE FUNCTION public.guard_if_auto_accounting_inputs()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE a uuid; b uuid; cid uuid;
BEGIN
 IF TG_OP<>'INSERT' THEN a:=OLD.insurance_company_id; END IF;
 IF TG_OP<>'DELETE' THEN b:=NEW.insurance_company_id; END IF;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[a,b]) AS u(v) WHERE v IS NOT NULL ORDER BY v LOOP
  PERFORM public.if_auto_lock_unchanged_company(cid);
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_freeze_cost_rates BEFORE INSERT OR UPDATE OR DELETE ON public.insurance_cost_rates FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_accounting_inputs();
CREATE TRIGGER if_auto_freeze_deposits BEFORE INSERT OR UPDATE OR DELETE ON public.insurance_company_deposits FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_accounting_inputs();
CREATE TRIGGER if_auto_freeze_withdrawals BEFORE UPDATE OR DELETE ON public.insurance_company_withdrawals FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_accounting_inputs();
CREATE FUNCTION public.guard_if_auto_company_change()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.business_code='skyline' THEN
  -- UPDATE/DELETE already acquires the company row lock.
  IF EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE company_id=OLD.id AND posted_at IS NULL) THEN
   RAISE EXCEPTION 'Skyline reconciliation pending' USING ERRCODE='40001';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_freeze_company BEFORE UPDATE OR DELETE ON public.insurance_companies FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_company_change();
CREATE FUNCTION public.guard_if_auto_old_commitment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.status IN ('policy_preparation','policy_available') AND OLD.insurance_company_id IS NOT NULL THEN
  IF TG_OP='DELETE' THEN
   PERFORM public.if_auto_lock_unchanged_company(OLD.insurance_company_id);
  ELSIF (OLD.insurance_company_id,OLD.actual_insurance_cost,OLD.insurance_cost_rate_id,OLD.status,OLD.insurance_company_selected_at)
   IS DISTINCT FROM (NEW.insurance_company_id,NEW.actual_insurance_cost,NEW.insurance_cost_rate_id,NEW.status,NEW.insurance_company_selected_at)
   AND NOT (OLD.status='policy_preparation' AND NEW.status='policy_available' AND OLD.insurance_company_id IS NOT DISTINCT FROM NEW.insurance_company_id
    AND OLD.actual_insurance_cost IS NOT DISTINCT FROM NEW.actual_insurance_cost AND OLD.insurance_cost_rate_id IS NOT DISTINCT FROM NEW.insurance_cost_rate_id
    AND OLD.insurance_company_selected_at IS NOT DISTINCT FROM NEW.insurance_company_selected_at
    AND EXISTS(SELECT 1 FROM public.if_auto_jobs j JOIN public.if_auto_purchase_intents i ON i.job_id=j.id WHERE j.request_id=OLD.id AND j.state='completed' AND i.state='verified' AND i.posted_at IS NULL AND i.company_id=OLD.insurance_company_id AND i.confirmed_cost=OLD.actual_insurance_cost)) THEN
   PERFORM public.if_auto_lock_unchanged_company(OLD.insurance_company_id);
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_freeze_old_commitment BEFORE UPDATE OR DELETE ON public.insurance_requests FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_old_commitment();
CREATE FUNCTION public.guard_if_auto_cap_change()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cid uuid;
BEGIN
 SELECT id INTO cid FROM public.insurance_companies WHERE business_code='skyline';
 PERFORM public.if_auto_lock_unchanged_company(cid);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_freeze_cap BEFORE UPDATE OR DELETE ON public.if_auto_financial_policy FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_cap_change();
REVOKE ALL ON FUNCTION public.if_auto_lock_unchanged_company(uuid),public.guard_if_auto_accounting_inputs(),public.guard_if_auto_company_change(),public.guard_if_auto_old_commitment(),public.guard_if_auto_cap_change() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.if_auto_lock_unchanged_company(uuid),public.guard_if_auto_accounting_inputs(),public.guard_if_auto_company_change(),public.guard_if_auto_old_commitment() TO service_role;
COMMIT;