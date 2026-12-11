-- Read-only schema inventory. Run only in the separately identified staging project.
-- No customer values, credentials, IDs, or documents are returned.
WITH required_columns(table_name,column_name) AS (
 VALUES
 ('insurance_requests','client_snapshot'),('insurance_requests','assigned_agent_id'),
 ('insurance_requests','insurance_start_date'),('insurance_requests','kimlik_expiration_date'),
 ('insurance_requests','actual_insurance_cost'),('insurance_requests','calculated_price'),
 ('payments','expected_amount'),('payments','status'),
 ('insurance_companies','business_code'),('insurance_cost_rates','real_cost'),
 ('insurance_company_deposits','deposit_date'),('insurance_company_withdrawals','cancelled_at'),
 ('insurance_policies','policy_year'),('uploaded_documents','document_type'),
 ('document_preparations','state'),('notification_outbox','event_key'),
 ('provinces','id'),('districts','province_id'),('neighborhoods','district_id')
), private_tables(name) AS (
 VALUES ('if_auto_settings'),('if_auto_setting_events'),('if_auto_jobs'),('if_auto_purchase_intents')
), required_functions(signature) AS (
 VALUES ('decide_payment(uuid,uuid,timestamptz,text,text,uuid,uuid)'),
 ('reserve_if_auto_job(uuid)'),
 ('release_if_auto_reservation(uuid,uuid,text)'),
 ('prepare_if_auto_purchase(uuid,uuid,text,numeric,numeric,numeric,timestamptz)'),
 ('verify_if_auto_purchase(uuid,uuid,numeric,text)'),
 ('complete_if_auto_job(uuid,uuid,uuid,date,date,jsonb)'),
 ('alert_if_auto_job(uuid,uuid,text)')
), checks AS (
 SELECT 'base_column' AS category,table_name||'.'||column_name AS item,
 EXISTS(SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public'
 AND c.table_name=r.table_name AND c.column_name=r.column_name) AS ok
 FROM required_columns r
 UNION ALL
 SELECT 'private_table',name,
 COALESCE((SELECT c.relrowsecurity
 AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
 AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname=p.name),false)
 FROM private_tables p
 UNION ALL
 SELECT 'server_rpc',signature,
 COALESCE((SELECT NOT p.prosecdef
 AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
 AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND has_function_privilege('service_role',p.oid,'EXECUTE')
 FROM pg_proc p WHERE p.oid=to_regprocedure('public.'||f.signature)),false)
 FROM required_functions f
)
SELECT category,item,ok FROM checks ORDER BY category,item;
