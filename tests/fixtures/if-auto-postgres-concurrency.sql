-- Isolated PostgreSQL service fixture; never execute against a hosted project.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid primary key,raw_app_meta_data jsonb);
CREATE TABLE public.insurance_companies(id uuid primary key,business_code text unique,is_active boolean not null);
CREATE TABLE public.insurance_cost_rates(id uuid primary key,insurance_company_id uuid references insurance_companies(id),min_age int,max_age int,duration_years int,real_cost numeric,effective_from date,created_at timestamptz default now(),is_active boolean);
CREATE TABLE public.insurance_requests(id uuid primary key,status text not null,source text not null,assigned_agent_id uuid,insurance_company_id uuid,insurance_cost_rate_id uuid,actual_insurance_cost numeric,insurance_company_selected_at timestamptz,insurance_company_selected_by uuid,assigned_at timestamptz,updated_at timestamptz,has_kimlik boolean default false,kimlik_expiration_date date,insurance_start_date date,calculated_age int default 26,calculated_price numeric default 650,insurance_duration_years int default 1,request_code text);
CREATE TABLE public.payments(request_id uuid references insurance_requests(id),status text,expected_amount numeric);
CREATE TABLE public.insurance_company_deposits(insurance_company_id uuid,amount numeric,deposit_date date);
CREATE TABLE public.insurance_company_withdrawals(insurance_company_id uuid,amount numeric,cancelled_at timestamptz);
CREATE TABLE public.document_preparations(storage_path text,source_path text,request_id uuid,state text,expires_at timestamptz);
CREATE TABLE public.insurance_policies(request_id uuid);
CREATE TABLE public.notification_outbox(event_key text unique,request_id uuid,template text,payload jsonb);
CREATE TABLE public.activity_logs(request_id uuid,user_id uuid,action text,description text);
GRANT USAGE ON SCHEMA public,auth TO service_role;
GRANT SELECT ON auth.users TO service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO service_role;
