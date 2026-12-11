-- Run only after the schema inventory passes, on the isolated STAGING project.
-- Read-only. A green result is not approval to enable IF AUTO.
BEGIN READ ONLY;
SELECT
 (SELECT count(*)=1 AND bool_and(NOT enabled AND NOT worker_ready) FROM public.if_auto_settings WHERE agent_code='if_auto') AS automation_disabled,
 (SELECT count(*)=1 FROM public.insurance_companies WHERE business_code='skyline' AND is_active) AS skyline_configured,
 (SELECT count(*)=1 AND bool_and(NOT public) FROM storage.buckets WHERE id='insurance-documents') AS private_document_bucket,
 (SELECT count(*)=1 FROM auth.users WHERE raw_app_meta_data->>'role'='agent' AND raw_app_meta_data->>'automation_agent'='if_auto') AS technical_actor_configured,
 (SELECT count(*)=0 FROM public.if_auto_purchase_intents WHERE posted_at IS NULL) AS no_unposted_intent;
ROLLBACK;
