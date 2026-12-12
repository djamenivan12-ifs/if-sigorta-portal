-- Read-only compatibility inventory; no customer rows or secret values.
WITH required_columns(table_name,column_name,expected_nullable) AS (
 VALUES ('insurance_requests','passport_number','NO'),
 ('insurance_requests','submission_fingerprint','YES'),
 ('insurance_company_deposits','amount','NO'),
 ('insurance_company_deposits','deposit_date','NO'),
 ('insurance_company_deposits','created_by','YES'),
 ('insurance_company_withdrawals','amount','NO'),
 ('insurance_company_withdrawals','created_by','NO'),
 ('insurance_company_withdrawals','withdrawal_date','NO'),
 ('insurance_cost_rates','real_cost','NO'),
 ('insurance_cost_rates','effective_from','NO'),
 ('notification_outbox','delivery_status','YES'),
 ('notification_outbox','provider_message_id','YES')
), required_tables(name) AS (
 VALUES ('accounting_operations'),('accounting_capture_metadata'),('insurance_cost_rate_history'),
 ('insurer_request_events'),('client_refunds'),('cancelled_request_archives')
), required_triggers(table_name,trigger_name) AS (
 VALUES ('insurance_companies','insurer_business_code_immutable'),
 ('insurance_cost_rates','accounting_rate_history'),
 ('insurance_nationality_rates','nationality_rate_immutable'),
 ('insurance_policies','adopt_prepared_policy'),
 ('insurance_requests','capture_insurer_request'),
 ('insurance_requests','enforce_nationality_request_cost'),
 ('insurance_requests','prevent_archived_request_id_reuse'),
 ('payments','guard_refunded_payment')
), required_rpc(signature) AS (
 VALUES ('accounting_write(text,jsonb,uuid)'),('accounting_write_base(text,jsonb,uuid)'),
 ('decide_payment(uuid,uuid,timestamptz,text,text,uuid,uuid)')
), checks AS (
 SELECT 'column' category, r.table_name||'.'||r.column_name item,
 EXISTS(SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name AND c.is_nullable=r.expected_nullable) ok FROM required_columns r
 UNION ALL SELECT 'table',name,to_regclass('public.'||name) IS NOT NULL FROM required_tables
 UNION ALL SELECT 'trigger',r.table_name||'.'||r.trigger_name,
 EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=r.table_name AND t.tgname=r.trigger_name AND NOT t.tgisinternal AND t.tgenabled IN ('O','A')) FROM required_triggers r
 UNION ALL SELECT 'rpc',signature,to_regprocedure('public.'||signature) IS NOT NULL FROM required_rpc
)
SELECT category,item,ok FROM checks ORDER BY category,item;
