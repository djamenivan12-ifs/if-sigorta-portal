-- Additional production-shaped accounting columns on the disposable CI fixture only.
-- Existing fixture rows are synthetic. Never run on either hosted project.
ALTER TABLE public.insurance_companies ADD COLUMN name text NOT NULL DEFAULT 'SYNTHETIC', ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.insurance_cost_rates ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.insurance_company_deposits ADD COLUMN id uuid DEFAULT gen_random_uuid(), ADD COLUMN payment_method text, ADD COLUMN reference text, ADD COLUMN note text, ADD COLUMN created_by uuid;
ALTER TABLE public.insurance_company_withdrawals ADD COLUMN id uuid DEFAULT gen_random_uuid(), ADD COLUMN withdrawal_date date DEFAULT current_date, ADD COLUMN reason text, ADD COLUMN reference text, ADD COLUMN created_by uuid, ADD COLUMN cancelled_by uuid;
CREATE TABLE public.accounting_operations(id uuid PRIMARY KEY, actor uuid NOT NULL, action text NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.accounting_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_operations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.accounting_operations TO service_role;
CREATE POLICY fixture_server ON public.accounting_operations TO service_role USING(true) WITH CHECK(true);
