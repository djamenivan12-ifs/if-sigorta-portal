-- Candidate SQL, applied ONLY by disposable integration test.
-- Promote through staging migration tooling after schema and concurrency review.
BEGIN;
CREATE TABLE public.if_auto_financial_policy (
  agent_code text PRIMARY KEY CHECK(agent_code='if_auto'),
  max_cost numeric(12,2) NOT NULL CHECK(max_cost>0),
  approved_products text[] NOT NULL CHECK(cardinality(approved_products)>0 AND array_position(approved_products,NULL) IS NULL)
);
ALTER TABLE public.if_auto_financial_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.if_auto_financial_policy FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.if_auto_financial_policy TO service_role;
CREATE POLICY if_auto_financial_policy_read ON public.if_auto_financial_policy FOR SELECT TO service_role USING(true);
-- No default row: purchase intents are blocked until an owner configures a policy.
CREATE FUNCTION public.guard_if_auto_financial_policy() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cfg public.if_auto_financial_policy%ROWTYPE;
BEGIN
 SELECT * INTO cfg FROM public.if_auto_financial_policy WHERE agent_code='if_auto';
 IF NOT FOUND OR NEW.purchase_cap>cfg.max_cost OR NEW.quoted_cost>cfg.max_cost OR (NEW.product=ANY(cfg.approved_products)) IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'IF AUTO financial policy denied' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_financial_policy_guard BEFORE INSERT ON public.if_auto_purchase_intents FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_financial_policy();

-- Conservative isolation: no new manual Skyline commitment or withdrawal
-- while ANY unposted auto intent exists. Serialize on the insurer row;
-- NOWAIT rejects competing writes rather than creating an inverted lock wait.
CREATE FUNCTION public.guard_if_auto_manual_commitment() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cid uuid;
BEGIN
 IF NEW.status NOT IN ('policy_preparation','policy_available') OR NEW.insurance_company_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.insurance_company_id IS NOT DISTINCT FROM NEW.insurance_company_id
     AND OLD.actual_insurance_cost IS NOT DISTINCT FROM NEW.actual_insurance_cost
     AND OLD.status IN ('policy_preparation','policy_available') THEN RETURN NEW; END IF;
 END IF;
 SELECT id INTO cid FROM public.insurance_companies WHERE id=NEW.insurance_company_id AND business_code='skyline' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN NEW; END IF;
 -- Only the existing atomic completion of this exact verified intent may
 -- convert its own commitment to a posted cost while other intents exist.
 IF EXISTS(SELECT 1 FROM public.if_auto_jobs j JOIN public.if_auto_purchase_intents i ON i.job_id=j.id
 WHERE j.request_id=NEW.id AND j.state='completed' AND i.state='verified' AND i.posted_at IS NULL
 AND i.company_id=cid AND i.confirmed_cost=NEW.actual_insurance_cost) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE company_id=cid AND posted_at IS NULL) THEN
  RAISE EXCEPTION 'Skyline reconciliation pending' USING ERRCODE='40001';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_manual_commitment_guard BEFORE INSERT OR UPDATE OF insurance_company_id,actual_insurance_cost,status ON public.insurance_requests FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_manual_commitment();

CREATE FUNCTION public.guard_if_auto_manual_withdrawal() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE cid uuid;
BEGIN
 SELECT id INTO cid FROM public.insurance_companies WHERE id=NEW.insurance_company_id AND business_code='skyline' FOR UPDATE NOWAIT;
 IF FOUND AND EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE company_id=cid AND posted_at IS NULL) THEN
  RAISE EXCEPTION 'Skyline reconciliation pending' USING ERRCODE='40001';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_manual_withdrawal_guard BEFORE INSERT ON public.insurance_company_withdrawals FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_manual_withdrawal();
REVOKE ALL ON FUNCTION public.guard_if_auto_financial_policy(),public.guard_if_auto_manual_commitment(),public.guard_if_auto_manual_withdrawal() FROM PUBLIC,anon,authenticated;
COMMIT;
