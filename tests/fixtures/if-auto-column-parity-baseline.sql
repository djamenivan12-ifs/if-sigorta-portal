-- Model only the observed staging columns, not a full clone.
CREATE TABLE public.if_auto_column_parity_fixture_marker(dummy boolean);
CREATE TABLE public.if_auto_settings(enabled boolean NOT NULL,worker_ready boolean NOT NULL);
INSERT INTO public.if_auto_settings VALUES(false,false);
CREATE TABLE public.if_auto_purchase_intents(posted_at timestamptz);
CREATE TABLE public.insurance_requests(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,passport_number text,created_at timestamptz NOT NULL DEFAULT now(),source text NOT NULL DEFAULT 'direct',status text NOT NULL DEFAULT 'draft');
CREATE TABLE public.insurance_company_deposits(amount numeric,deposit_date date);
CREATE TABLE public.insurance_company_withdrawals(amount numeric,cancelled_at timestamptz);
CREATE TABLE public.insurance_cost_rates(min_age integer,max_age integer,duration_years integer,real_cost numeric,effective_from date);
CREATE TABLE public.notification_outbox(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);
INSERT INTO public.insurance_requests(passport_number) VALUES('FIXTURE-PASSPORT');
INSERT INTO public.insurance_company_deposits VALUES(1000.00,CURRENT_DATE);
INSERT INTO public.insurance_cost_rates VALUES(18,65,1,345.00,CURRENT_DATE);
