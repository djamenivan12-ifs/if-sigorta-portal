-- Disposable PostgreSQL rehearsal ONLY. Not an installable migration.
-- Verified production column metadata, constraint and index definitions,
-- 2026-12-13. Never round existing accounting values or backfill a fake actor.
BEGIN;
DO $guard$
BEGIN
 IF current_database() <> 'if_auto_fixture' OR to_regclass('public.if_auto_column_parity_fixture_marker') IS NULL THEN
  RAISE EXCEPTION 'disposable fixture required';
 END IF;
 IF EXISTS (SELECT 1 FROM public.if_auto_settings WHERE enabled OR worker_ready)
 OR EXISTS (SELECT 1 FROM public.if_auto_purchase_intents WHERE posted_at IS NULL) THEN
  RAISE EXCEPTION 'unsafe fixture state';
 END IF;
END $guard$;
LOCK TABLE public.insurance_requests,public.insurance_company_deposits,public.insurance_company_withdrawals,public.insurance_cost_rates,public.notification_outbox IN ACCESS EXCLUSIVE MODE;
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM public.insurance_requests WHERE passport_number IS NULL)
 OR EXISTS(SELECT 1 FROM public.insurance_company_deposits WHERE amount IS NULL OR deposit_date IS NULL OR amount<=0 OR amount>9999999999.99 OR amount<>round(amount,2))
 OR EXISTS(SELECT 1 FROM public.insurance_cost_rates WHERE real_cost IS NULL OR effective_from IS NULL OR real_cost<0 OR real_cost>999999999.99 OR real_cost<>round(real_cost,2))
 OR EXISTS(SELECT 1 FROM public.insurance_company_withdrawals) THEN
  RAISE EXCEPTION 'existing rows require explicit reviewed remediation';
 END IF;
END $check$;
ALTER TABLE public.insurance_requests ALTER COLUMN passport_number SET NOT NULL, ADD COLUMN submission_fingerprint text;
CREATE INDEX direct_request_recent_fingerprint ON public.insurance_requests USING btree (submission_fingerprint, created_at DESC) WHERE source='direct' AND status<>'cancelled';
ALTER TABLE public.insurance_company_deposits ALTER COLUMN amount TYPE numeric(12,2),ALTER COLUMN amount SET NOT NULL,ALTER COLUMN deposit_date SET DEFAULT CURRENT_DATE,ALTER COLUMN deposit_date SET NOT NULL,ADD COLUMN created_by uuid,ADD CONSTRAINT insurance_company_deposits_amount_check CHECK(amount>0);
ALTER TABLE public.insurance_company_withdrawals ALTER COLUMN amount SET NOT NULL,ADD COLUMN created_by uuid NOT NULL,ADD COLUMN withdrawal_date date NOT NULL,ADD CONSTRAINT insurance_company_withdrawals_amount_check CHECK(amount>0 AND amount<=999999999.99 AND amount=round(amount,2));
ALTER TABLE public.insurance_cost_rates ALTER COLUMN real_cost TYPE numeric(12,2),ALTER COLUMN real_cost SET NOT NULL,ALTER COLUMN effective_from SET NOT NULL,ALTER COLUMN effective_from SET DEFAULT CURRENT_DATE,ADD CONSTRAINT insurance_cost_rates_real_cost_check CHECK(real_cost>=0),ADD CONSTRAINT accounting_rate_values CHECK(min_age>=0 AND max_age>=min_age AND max_age<=10000 AND duration_years IN (1,2) AND real_cost>=0 AND real_cost<=999999999.99 AND real_cost=round(real_cost,2));
ALTER TABLE public.notification_outbox ADD COLUMN delivery_status text,ADD COLUMN delivery_error text,ADD COLUMN provider_message_id text,ADD COLUMN delivery_updated_at timestamptz,ADD CONSTRAINT notification_outbox_delivery_status_check CHECK(delivery_status IN ('accepted','sent','delivered','read','failed','delivery_delayed','bounced','complained','suppressed'));
CREATE UNIQUE INDEX notification_provider_message ON public.notification_outbox USING btree(provider_message_id) WHERE provider_message_id IS NOT NULL;
COMMIT;
